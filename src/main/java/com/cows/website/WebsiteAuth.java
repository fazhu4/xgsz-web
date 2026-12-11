package com.cows.website;

import com.cows.commons.api.BaseResponse;
import jakarta.servlet.http.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;

@RestController
@RequestMapping("/api/auth")
public class WebsiteAuth {
    private final JdbcTemplate db;private final PasswordEncoder encoder;private final TransactionTemplate tx;private final WebsiteThrottle throttle;private final WebsiteSessions sessions;
    private final String setupToken;
    public WebsiteAuth(JdbcTemplate db,PasswordEncoder encoder,TransactionTemplate tx,WebsiteThrottle throttle,WebsiteSessions sessions,@Value("${xgsz.auth.setup-token:}") String setupToken){this.db=db;this.encoder=encoder;this.tx=tx;this.throttle=throttle;this.sessions=sessions;this.setupToken=Objects.toString(setupToken,"").trim();}
    public record Credentials(@NotBlank @Pattern(regexp="[a-zA-Z0-9_-]{3,40}") String username,@NotBlank @Size(max=64) String password){}
    public record SetupCredentials(@NotBlank @Pattern(regexp="[a-zA-Z0-9_-]{3,40}") String username,@NotBlank @Size(max=64) String password,@Size(max=200) String setupToken){}
    private boolean validSetupToken(String provided){return !setupToken.isEmpty() && provided!=null && MessageDigest.isEqual(provided.trim().getBytes(StandardCharsets.UTF_8),setupToken.getBytes(StandardCharsets.UTF_8));}
    @GetMapping("/session") Object session(HttpServletRequest request,CsrfToken csrf){
        var auth=SecurityContextHolder.getContext().getAuthentication();boolean authenticated=auth!=null && auth.isAuthenticated() && !"anonymousUser".equals(auth.getPrincipal());
        boolean adminsEmpty=db.queryForObject("SELECT COUNT(*) FROM Admins WHERE isDeleted=0",Integer.class)==0;
        boolean setupRequired=!setupToken.isEmpty() && adminsEmpty;
        boolean setupBlocked=setupToken.isEmpty() && adminsEmpty;
        return BaseResponse.success(Map.of("authenticated",authenticated,"username",authenticated?auth.getName():"","setupRequired",setupRequired,"setupBlocked",setupBlocked,"csrf",csrf.getToken()));
    }
    @PostMapping("/setup") Object setup(@Valid @RequestBody SetupCredentials input,@RequestHeader(value="X-Setup-Token",required=false) String headerToken){
        String candidate=input.setupToken()!=null && !input.setupToken().isBlank()?input.setupToken():headerToken;
        if(!validSetupToken(candidate))throw new ResponseStatusException(HttpStatus.FORBIDDEN,"管理员初始化未授权或口令无效");
        if(input.password.length()<12 || input.password.getBytes(StandardCharsets.UTF_8).length>72)throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"密码需为12至64个字符，且不超过72字节");
        if(db.queryForObject("SELECT COUNT(*) FROM Admins WHERE isDeleted=0",Integer.class)>0)throw new ResponseStatusException(HttpStatus.CONFLICT,"管理员已创建，请登录");
        try { tx.executeWithoutResult(status->{if(!db.queryForList("SELECT id FROM Admins WHERE isDeleted=0 FOR UPDATE",Integer.class).isEmpty())throw new ResponseStatusException(HttpStatus.CONFLICT,"管理员已创建，请登录");db.update("INSERT INTO site_metadata(name,content_value) VALUES('admin-created','true')");db.update("INSERT INTO Admins(userName,password,isEnable,isDeleted) VALUES(?,?,1,0)",input.username,encoder.encode(input.password));}); }
        catch(org.springframework.dao.DuplicateKeyException e){throw new ResponseStatusException(HttpStatus.CONFLICT,"管理员已创建，请登录");}
        return BaseResponse.success(Map.of("username",input.username));
    }
    @PostMapping("/login") Object login(@Valid @RequestBody Credentials input,HttpServletRequest request,HttpServletResponse response){
        throttle.check("login:"+request.getRemoteAddr(),20);
        var rows=db.queryForList("SELECT id,userName,password FROM Admins WHERE LOWER(userName)=LOWER(?) AND isEnable=1 AND isDeleted=0",input.username);
        String hash=rows.size()!=1?"$2a$10$ZsmwVktTDiA1R2z0sV4n8uNxZ6AMbgzlxdKLSdgx1VsbWLVwOHnCG":Objects.toString(rows.get(0).get("password"),"");
        if(!encoder.matches(input.password,hash) || rows.size()!=1)throw new ResponseStatusException(HttpStatus.UNAUTHORIZED,"账号或密码不正确");
        String canonicalUser=Objects.toString(rows.get(0).get("userName"));
        int adminId=((Number)rows.get(0).get("id")).intValue();
        request.getSession();request.changeSessionId();
        var context=SecurityContextHolder.createEmptyContext();context.setAuthentication(UsernamePasswordAuthenticationToken.authenticated(canonicalUser,null,List.of(new SimpleGrantedAuthority("ROLE_ADMIN"))));
        SecurityContextHolder.setContext(context);new HttpSessionSecurityContextRepository().saveContext(context,request,response);
        sessions.add(canonicalUser,request.getSession());
        request.getSession().setAttribute("website-password-version",hash);
        request.getSession().setAttribute("website-admin-id",adminId);
        return BaseResponse.success(Map.of("username",canonicalUser));
    }
    @PostMapping("/logout") Object logout(HttpServletRequest request,HttpServletResponse response){
        var session=request.getSession(false);if(session!=null){var auth=SecurityContextHolder.getContext().getAuthentication();if(auth!=null)sessions.remove(auth.getName(),session);session.invalidate();}SecurityContextHolder.clearContext();
        Cookie cookie=new Cookie("JSESSIONID","");cookie.setHttpOnly(true);cookie.setPath("/");cookie.setMaxAge(0);cookie.setAttribute("SameSite","Strict");response.addCookie(cookie);
        return BaseResponse.success();
    }
}
