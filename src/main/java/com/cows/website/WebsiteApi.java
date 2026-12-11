package com.cows.website;

import com.cows.commons.api.BaseResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;
import java.util.*;

@RestController
@RequestMapping("/api")
public class WebsiteApi {
    private static final int MAX_RECENT_INQUIRIES = 2000;
    private static final long INQUIRY_DEDUP_MS = 600_000L;
    private record CachedInquiryReceipt(long createdAt, String payloadHash, Map<String,Object> receipt) {}
    private final Map<String, CachedInquiryReceipt> recentInquiries = Collections.synchronizedMap(new LinkedHashMap<>(128, 0.75f, true) {
        @Override protected boolean removeEldestEntry(Map.Entry<String, CachedInquiryReceipt> eldest) {
            return size() > MAX_RECENT_INQUIRIES;
        }
    });
    private final Map<String, java.util.concurrent.CompletableFuture<CachedInquiryReceipt>> inFlightInquiries = new java.util.concurrent.ConcurrentHashMap<>();
    private final WebsiteService service; private final JdbcTemplate db; private final WebsiteThrottle throttle; private final WebsiteMarket market; private final TransactionTemplate readSnapshotTx;
    public WebsiteApi(WebsiteService service,JdbcTemplate db,WebsiteThrottle throttle,WebsiteMarket market,PlatformTransactionManager txManager) {
        this.service=service;this.db=db;this.throttle=throttle;this.market=market;
        this.readSnapshotTx=new TransactionTemplate(txManager);
        this.readSnapshotTx.setReadOnly(true);
        this.readSnapshotTx.setIsolationLevel(TransactionDefinition.ISOLATION_REPEATABLE_READ);
    }
    @GetMapping("/health") Object health(){
        if(db.queryForObject("SELECT COUNT(*) FROM site_metadata WHERE name IN ('initial-content-v1','cms-catalog-v1')",Integer.class)!=2)
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,"数据服务正在初始化");
        String database=db.execute((org.springframework.jdbc.core.ConnectionCallback<String>) connection->{
            try(var statement=connection.createStatement();var result=statement.executeQuery("SELECT 1")){if(!result.next())throw new java.sql.SQLException("数据库不可用");}
            return connection.getMetaData().getDatabaseProductName();
        });
        return BaseResponse.success(Map.of("status","ok","storage","database","database",database,"productService","upstream-ProductServiceImpl"));
    }
    private Object content(boolean manager){
        var content = readSnapshotTx.execute(status -> {
            var snapshot=service.content(manager);
            snapshot.put("market",market.list(manager));
            snapshot.put("marketSettings",market.settings());
            snapshot.put("marketCatalog",market.catalog(manager));
            return snapshot;
        });
        return BaseResponse.success(content);
    }
    @GetMapping("/public/content") Object publicContent(){return content(false);}
    @GetMapping("/public/market/price-history") Object marketPriceHistory(
        @RequestParam(required=false) String keyword,
        @RequestParam(required=false) String itemId,
        @RequestParam(required=false) String category,
        @RequestParam(required=false) String metric,
        @RequestParam(required=false) String from,
        @RequestParam(required=false) String to
    ){return BaseResponse.success(market.priceHistory(keyword,itemId,category,metric,from,to));}
    @GetMapping("/public/wecom-qr") org.springframework.http.ResponseEntity<byte[]> publicWecomQr(){
        return org.springframework.http.ResponseEntity.ok().contentType(org.springframework.http.MediaType.IMAGE_PNG)
            .cacheControl(org.springframework.http.CacheControl.maxAge(java.time.Duration.ofDays(1)).cachePublic())
            .header("X-Content-Type-Options","nosniff").body(service.publicQrImage());
    }
    @GetMapping("/admin/content") Object adminContent(){return content(true);}
    @PostMapping("/admin/{kind:products|services}") @ResponseStatus(HttpStatus.CREATED)
    Object create(@PathVariable String kind,@RequestBody WebsiteService.ContentInput input){return BaseResponse.success(service.save(kind,null,input));}
    @PutMapping("/admin/{kind:products|services}/{id}") Object update(@PathVariable String kind,@PathVariable String id,@RequestBody WebsiteService.ContentInput input){return BaseResponse.success(service.save(kind,id,input));}
    @DeleteMapping("/admin/{kind:products|services}/{id}") Object delete(@PathVariable String kind,@PathVariable String id,@RequestParam long version){service.delete(kind,id,version);return BaseResponse.success();}
    @PutMapping("/admin/settings") Object settings(@RequestBody Map<String,Object> input){return BaseResponse.success(service.settings(input));}

    public record Inquiry(@NotBlank @Size(max=100) String name,@NotBlank @Pattern(regexp="[+]?[0-9]{7,20}") String phone,@NotBlank @Size(max=200) String company,@NotBlank @Size(max=200) String intent,@NotBlank @Size(max=4000) String message,@AssertTrue boolean consent,@Size(max=100) String clientRequestId){}
    private static String inquiryHash(Inquiry input) {
        try {
            var digest = java.security.MessageDigest.getInstance("SHA-256");
            String canonical = String.join("\0", input.name.trim(), input.phone.trim(), input.company.trim(), input.intent.trim(), input.message.trim());
            return Base64.getEncoder().encodeToString(digest.digest(canonical.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
        } catch (Exception e) { throw new IllegalStateException(e); }
    }
    @PostMapping("/public/inquiries") @ResponseStatus(HttpStatus.CREATED)
    Object inquire(@Valid @RequestBody Inquiry input,jakarta.servlet.http.HttpServletRequest request){
        String reqKey=input.clientRequestId()==null?"":input.clientRequestId().trim();
        String payloadHash=reqKey.isEmpty()?"":inquiryHash(input);
        java.util.concurrent.CompletableFuture<CachedInquiryReceipt> ownedFuture=null;
        if(!reqKey.isEmpty()){
            var cached=recentInquiries.get(reqKey);
            if(cached!=null && System.currentTimeMillis()-cached.createdAt()<INQUIRY_DEDUP_MS){
                if(!Objects.equals(cached.payloadHash(),payloadHash))throw new ResponseStatusException(HttpStatus.CONFLICT,"同一请求内容已变更，请刷新或重新提交");
                return BaseResponse.success(cached.receipt());
            }
            var candidate=new java.util.concurrent.CompletableFuture<CachedInquiryReceipt>();
            var active=inFlightInquiries.putIfAbsent(reqKey,candidate);
            if(active!=null){
                try{
                    var done=active.get();
                    if(!Objects.equals(done.payloadHash(),payloadHash))throw new ResponseStatusException(HttpStatus.CONFLICT,"同一请求内容已变更，请刷新或重新提交");
                    return BaseResponse.success(done.receipt());
                }catch(ResponseStatusException r){throw r;}
                catch(Exception e){throw new ResponseStatusException(HttpStatus.CONFLICT,"请求处理中，请稍后重试");}
            }
            ownedFuture=candidate;
            cached=recentInquiries.get(reqKey);
            if(cached!=null && System.currentTimeMillis()-cached.createdAt()<INQUIRY_DEDUP_MS){
                inFlightInquiries.remove(reqKey,ownedFuture);
                ownedFuture.complete(cached);
                if(!Objects.equals(cached.payloadHash(),payloadHash))throw new ResponseStatusException(HttpStatus.CONFLICT,"同一请求内容已变更，请刷新或重新提交");
                return BaseResponse.success(cached.receipt());
            }
        }
        try{
            throttle.check("inquiry:"+request.getRemoteAddr(),10);
            String id=UUID.randomUUID().toString();
            String nowIso=java.time.Instant.now().toString();
            db.update("INSERT INTO site_inquiry(id,name,phone,company,intent,message,consent) VALUES(?,?,?,?,?,?,?)",id,input.name.trim(),input.phone,input.company.trim(),input.intent.trim(),input.message.trim(),true);
            var receipt=Map.<String,Object>of("id",id,"status","pending","date",nowIso);
            if(!reqKey.isEmpty()){
                var saved=new CachedInquiryReceipt(System.currentTimeMillis(),payloadHash,receipt);
                recentInquiries.put(reqKey,saved);
                if(ownedFuture!=null)ownedFuture.complete(saved);
            }
            return BaseResponse.success(receipt);
        }catch(Throwable t){
            if(ownedFuture!=null)ownedFuture.completeExceptionally(t);
            throw t;
        }finally{
            if(ownedFuture!=null)inFlightInquiries.remove(reqKey,ownedFuture);
        }
    }
    @GetMapping("/admin/inquiries") Object inquiries(){
        return BaseResponse.success(db.query("SELECT * FROM site_inquiry ORDER BY created_at DESC",(rs,i)->Map.of("id",rs.getString("id"),"name",rs.getString("name"),"phone",rs.getString("phone"),"company",rs.getString("company"),"intent",rs.getString("intent"),"message",rs.getString("message"),"status",rs.getString("status"),"date",rs.getTimestamp("created_at").toInstant().toString())));
    }
    @PatchMapping("/admin/inquiries/{id}") Object inquiryStatus(@PathVariable String id,@RequestBody Map<String,String> input){
        String status=input.get("status");if(status==null || !Set.of("pending","done").contains(status))throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"咨询状态无效");
        String expectedStatus=input.get("expectedStatus");
        if(expectedStatus!=null && !Set.of("pending","done").contains(expectedStatus))throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"原咨询状态无效");
        int updated=expectedStatus==null
            ? db.update("UPDATE site_inquiry SET status=? WHERE id=?",status,id)
            : db.update("UPDATE site_inquiry SET status=? WHERE id=? AND status=?",status,id,expectedStatus);
        if(updated==0){
            if(db.queryForObject("SELECT COUNT(*) FROM site_inquiry WHERE id=?",Integer.class,id)==0)throw new ResponseStatusException(HttpStatus.NOT_FOUND,"咨询记录不存在");
            throw new ResponseStatusException(HttpStatus.CONFLICT,"咨询状态已被其他页面修改，请刷新后重试");
        }
        return BaseResponse.success();
    }
}
