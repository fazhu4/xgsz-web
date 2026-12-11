package com.cows.website;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.*;

@Service
public class WebsiteMarket {
    static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");
    static final Set<String> VALID_CATEGORIES = Set.of("rental", "server", "gpu", "memory", "token", "accessory");
    static final Set<String> VALID_PRICE_MODES = Set.of("fixed", "range", "unquoted");
    static final List<Map<String, String>> CATEGORIES = List.of(
        Map.of("key", "rental", "name", "算力租赁", "badge", "可租", "description", "1–8 卡灵活租用，支持包月、包年、按小时与按流量试算"),
        Map.of("key", "server", "name", "整机出售", "badge", "在售", "description", "现货/定制 GPU 整机服务器，均可定制双卡四卡（水冷/液冷）"),
        Map.of("key", "gpu", "name", "显卡", "badge", "在售", "description", "专业计算卡、加速模组与工作站显卡"),
        Map.of("key", "memory", "name", "内存条", "badge", "在售", "description", "DDR5 / DDR4 服务器内存条，可批量询价"),
        Map.of("key", "token", "name", "Token", "badge", "待上架", "description", "API 与推理 Token 资源即将开放"),
        Map.of("key", "accessory", "name", "配件", "badge", "待上架", "description", "网络、存储与散热等配套硬件即将开放")
    );
    private static final Map<String, Integer> CATEGORY_ORDER = Map.of(
        "rental", 0, "server", 1, "gpu", 2, "memory", 3, "token", 4, "accessory", 5
    );

    private final JdbcTemplate db;
    private final ObjectMapper json;

    public WebsiteMarket(JdbcTemplate db, ObjectMapper json) {
        this.db = db;
        this.json = json;
    }

    public record Input(
        @NotBlank @Size(max = 100) String name,
        @NotBlank @Size(max = 60) String brand,
        @NotNull @DecimalMin("1") @DecimalMax("100000") @Digits(integer = 6, fraction = 0) BigDecimal memory,
        @NotNull @DecimalMin("0") @Digits(integer = 9, fraction = 2) BigDecimal monthly8,
        @NotNull @DecimalMin("0") @Digits(integer = 6, fraction = 2) BigDecimal hourly,
        @NotNull @Size(max = 60) String series,
        @NotNull @Size(max = 200) String use,
        @NotNull @DecimalMin("0") @Digits(integer = 6, fraction = 0) BigDecimal sortOrder,
        @NotNull Boolean published,
        @Min(0) long version
    ) {}

    public record PosterInput(
        @NotBlank @Size(max = 500) String thumb,
        @Size(max = 500) String full,
        @Size(max = 120) String label
    ) {}

    public record CatalogInput(
        @NotBlank @Size(max = 30) String category,
        @NotBlank @Size(max = 120) String name,
        @Size(max = 120) String model,
        List<@Size(max = 80) String> aliases,
        @NotBlank @Size(max = 80) String brand,
        @DecimalMin("0") @DecimalMax("100000") @Digits(integer = 6, fraction = 0) BigDecimal memory,
        @Size(max = 60) String series,
        @Size(max = 400) String use,
        Map<String, @Size(max = 200) String> specs,
        @NotBlank @Size(max = 20) String priceMode,
        @DecimalMin("0") @Digits(integer = 12, fraction = 2) BigDecimal price,
        @DecimalMin("0") @Digits(integer = 12, fraction = 2) BigDecimal minPrice,
        @DecimalMin("0") @Digits(integer = 12, fraction = 2) BigDecimal maxPrice,
        @Size(max = 30) String priceUnit,
        @DecimalMin("0") @Digits(integer = 9, fraction = 2) BigDecimal monthly8,
        @DecimalMin("0") @Digits(integer = 6, fraction = 2) BigDecimal hourly,
        @Size(max = 300) String rentalNote,
        @Min(0) @Max(10000000) Integer stockQty,
        @Size(max = 20) String stockUnit,
        @Size(max = 500) String imageUrl,
        @Size(max = 12) List<@NotNull @Valid PosterInput> posters,
        @NotNull @DecimalMin("0") @Digits(integer = 6, fraction = 0) BigDecimal sortOrder,
        @NotNull Boolean published,
        @Min(0) long version
    ) {}

    public record SettingsInput(
        @NotNull @DecimalMin("0") @Digits(integer = 6, fraction = 2) BigDecimal trafficRate,
        @Min(0) long version
    ) {}

    public record PricePointInput(
        @NotBlank @Size(max = 20) String date,
        @Size(max = 40) String metric,
        @Size(max = 40) String basis,
        @DecimalMin("0") @Digits(integer = 12, fraction = 2) BigDecimal price,
        @DecimalMin("0") @Digits(integer = 12, fraction = 2) BigDecimal minPrice,
        @DecimalMin("0") @Digits(integer = 12, fraction = 2) BigDecimal maxPrice,
        @Size(max = 20) String priceStatus,
        @Size(max = 30) String unit,
        @Size(max = 40) String source,
        @Size(max = 200) String note,
        @Min(0) long version
    ) {}

    private Map<String, Object> parse(String payload) {
        try {
            return json.readValue(payload, new TypeReference<LinkedHashMap<String, Object>>() {});
        } catch (Exception e) {
            throw new IllegalStateException("算力市场数据无法读取", e);
        }
    }

    private String encode(Object value) {
        try {
            return json.writeValueAsString(value);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private ResponseStatusException bad(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }

    private String today() {
        return LocalDate.now(ZONE).toString();
    }

    private BigDecimal toDecimal(Object value) {
        if (value == null) return null;
        if (value instanceof BigDecimal b) return b;
        if (value instanceof Number n) return BigDecimal.valueOf(n.doubleValue());
        String s = value.toString().trim();
        return s.isEmpty() ? null : new BigDecimal(s);
    }

    private boolean sameDecimal(BigDecimal a, BigDecimal b) {
        if (a == null && b == null) return true;
        if (a == null || b == null) return false;
        return a.compareTo(b) == 0;
    }

    private String norm(String value) {
        return Objects.toString(value, "").toLowerCase(Locale.ROOT).replaceAll("\\s+", "");
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> list(boolean manager) {
        var rows = db.query("SELECT id,payload,version FROM site_content WHERE kind='market' ORDER BY id", (rs, i) -> {
            var row = parse(rs.getString("payload"));
            row.put("id", rs.getString("id"));
            row.put("version", rs.getLong("version"));
            return row;
        });
        return rows.stream()
            .filter(row -> manager || Boolean.TRUE.equals(row.get("published")))
            .sorted(Comparator.comparingInt(row -> ((Number) row.getOrDefault("sortOrder", 0)).intValue()))
            .toList();
    }

    @Transactional(readOnly = true)
    public Map<String, Object> catalog(boolean manager) {
        var rows = db.query("SELECT id,kind,payload,version FROM site_content WHERE kind IN ('market','market-catalog') ORDER BY id", (rs, i) -> {
            var raw = parse(rs.getString("payload"));
            String kind = rs.getString("kind");
            String id = rs.getString("id");
            long version = rs.getLong("version");
            return normalizeCatalogItem(id, kind, raw, version, manager);
        });
        var items = rows.stream()
            .filter(row -> manager || Boolean.TRUE.equals(row.get("published")))
            .sorted(Comparator
                .comparingInt((Map<String, Object> row) -> CATEGORY_ORDER.getOrDefault(Objects.toString(row.get("category"), "rental"), 99))
                .thenComparingInt(row -> ((Number) row.getOrDefault("sortOrder", 0)).intValue())
                .thenComparing(row -> Objects.toString(row.get("id"), "")))
            .toList();
        var result = new LinkedHashMap<String, Object>();
        result.put("categories", CATEGORIES);
        result.put("items", items);
        return result;
    }

    private Map<String, Object> normalizeCatalogItem(String id, String kind, Map<String, Object> raw, long version, boolean includeVersion) {
        var item = new LinkedHashMap<String, Object>();
        String category = "market".equals(kind) ? "rental" : Objects.toString(raw.get("category"), "server");
        item.put("id", id);
        item.put("category", category);
        item.put("name", Objects.toString(raw.get("name"), ""));
        item.put("model", Objects.toString(raw.getOrDefault("model", raw.get("name")), ""));
        item.put("aliases", raw.get("aliases") instanceof List<?> list ? list : List.of());
        item.put("brand", Objects.toString(raw.get("brand"), ""));
        item.put("memory", raw.get("memory"));
        item.put("series", Objects.toString(raw.get("series"), ""));
        item.put("use", Objects.toString(raw.get("use"), ""));
        item.put("specs", raw.get("specs") instanceof Map<?, ?> map ? map : Map.of());

        if ("rental".equals(category)) {
            BigDecimal m8 = toDecimal(raw.get("monthly8"));
            BigDecimal hr = toDecimal(raw.get("hourly"));
            item.put("priceMode", "fixed");
            item.put("price", m8);
            item.put("minPrice", null);
            item.put("maxPrice", null);
            item.put("priceUnit", "元/8卡·月");
            item.put("monthly8", m8);
            item.put("hourly", hr);
            item.put("rentalNote", Objects.toString(raw.get("rentalNote"), ""));
            item.put("stockQty", raw.get("stockQty"));
            item.put("stockUnit", Objects.toString(raw.get("stockUnit"), "台"));
        } else {
            String mode = Objects.toString(raw.get("priceMode"), raw.get("price") != null ? "fixed" : "unquoted");
            item.put("priceMode", mode);
            item.put("price", "fixed".equals(mode) ? toDecimal(raw.get("price")) : null);
            item.put("minPrice", "range".equals(mode) ? toDecimal(raw.get("minPrice")) : null);
            item.put("maxPrice", "range".equals(mode) ? toDecimal(raw.get("maxPrice")) : null);
            item.put("priceUnit", Objects.toString(raw.get("priceUnit"), "server".equals(category) ? "元/台" : "memory".equals(category) ? "元/条" : "元/卡"));
            item.put("stockQty", raw.get("stockQty"));
            item.put("stockUnit", Objects.toString(raw.get("stockUnit"), "memory".equals(category) ? "条" : "gpu".equals(category) ? "张" : "台"));
        }

        item.put("imageUrl", Objects.toString(raw.get("imageUrl"), ""));
        item.put("posters", raw.get("posters") instanceof List<?> list ? list : List.of());
        item.put("sortOrder", ((Number) raw.getOrDefault("sortOrder", 0)).intValue());
        item.put("published", !Boolean.FALSE.equals(raw.get("published")));
        item.put("priceDate", Objects.toString(raw.get("priceDate"), ""));
        if (includeVersion) item.put("version", version);
        return item;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> settings() {
        return db.queryForObject("SELECT payload,version FROM site_content WHERE id='market-settings' AND kind='market-settings'", (rs, i) -> {
            var result = parse(rs.getString("payload"));
            result.put("version", rs.getLong("version"));
            return result;
        });
    }

    private long lock(String id, String kind) {
        var versions = db.queryForList("SELECT version FROM site_content WHERE id=? AND kind=? FOR UPDATE", Long.class, id, kind);
        if (versions.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "算力市场内容不存在，请刷新列表");
        return versions.get(0);
    }

    private void checkVersion(long actual, long expected) {
        if (actual != expected) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "内容已被其他页面修改，请刷新后重试；当前输入尚未保存");
        }
    }

    @Transactional
    public Map<String, Object> save(String id, Input input) {
        Map<String, Object> existing = new LinkedHashMap<>();
        long version = 1;
        if (id != null) {
            var rows = db.queryForList("SELECT payload,version FROM site_content WHERE id=? AND kind='market' FOR UPDATE", id);
            if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "算力市场内容不存在，请刷新列表");
            version = ((Number) rows.get(0).get("version")).longValue();
            checkVersion(version, input.version());
            version++;
            existing = parse(Objects.toString(rows.get(0).get("payload"), "{}"));
        }

        BigDecimal oldMonthly8 = toDecimal(existing.get("monthly8"));
        BigDecimal oldHourly = toDecimal(existing.get("hourly"));
        String date = today();
        boolean m8Changed = id == null || !sameDecimal(oldMonthly8, input.monthly8());
        boolean hrChanged = id == null || !sameDecimal(oldHourly, input.hourly());
        boolean priceChanged = m8Changed || hrChanged;

        var payload = new LinkedHashMap<String, Object>(existing);
        payload.put("name", input.name().trim());
        payload.put("brand", input.brand().trim());
        payload.put("memory", input.memory().intValueExact());
        payload.put("monthly8", input.monthly8());
        payload.put("hourly", input.hourly());
        payload.put("series", input.series().trim());
        payload.put("use", input.use().trim());
        payload.put("sortOrder", input.sortOrder().intValueExact());
        payload.put("published", input.published());
        payload.put("priceDate", priceChanged ? date : Objects.toString(existing.get("priceDate"), date));

        if (id == null) {
            id = "gpu-" + UUID.randomUUID();
            db.update("INSERT INTO site_content(id,kind,payload,version) VALUES(?,'market',?,1)", id, encode(payload));
        } else {
            db.update("UPDATE site_content SET payload=?,version=?,updated_at=CURRENT_TIMESTAMP(6) WHERE id=? AND kind='market'", encode(payload), version, id);
        }

        if (m8Changed) {
            upsertHistoryPoint(id, "rental", "monthly8", "site", date, input.monthly8(), null, null, "fixed", "元/8卡·月", "site", "后台更新八卡月价");
        }
        if (hrChanged) {
            upsertHistoryPoint(id, "rental", "hourly", "site", date, input.hourly(), null, null, "fixed", "元/卡·时", "site", "后台更新小时参考价");
        }

        payload.put("id", id);
        payload.put("version", version);
        return payload;
    }

    @Transactional
    public Map<String, Object> saveCatalog(String id, CatalogInput input) {
        String category = input.category().trim();
        if (!VALID_CATEGORIES.contains(category)) throw bad("不支持的商品分类");
        String priceMode = input.priceMode().trim();
        if (!VALID_PRICE_MODES.contains(priceMode)) throw bad("不支持的报价方式");

        if ("rental".equals(category)) {
            if (input.memory() == null || input.memory().intValue() < 1) throw bad("租赁资源必须填写单卡显存");
            if (input.monthly8() == null || input.hourly() == null) throw bad("租赁资源必须填写八卡月价和小时价");
            priceMode = "fixed";
        } else {
            if ("fixed".equals(priceMode) && input.price() == null) throw bad("固定报价模式下必须填写价格");
            if ("range".equals(priceMode)) {
                if (input.minPrice() == null || input.maxPrice() == null) throw bad("区间报价必须填写最低和最高价");
                if (input.minPrice().compareTo(input.maxPrice()) > 0) throw bad("区间最低价不能高于最高价");
            }
            if (!"unquoted".equals(priceMode) && (input.priceUnit() == null || input.priceUnit().trim().isEmpty())) {
                throw bad("请填写价格单位");
            }
        }

        String safeThumb = WebsiteMedia.safeImage(Objects.toString(input.imageUrl(), "").trim());
        List<Map<String, String>> safePosters = new ArrayList<>();
        if (input.posters() != null) {
            if (input.posters().size() > 12) throw bad("海报最多支持 12 张");
            for (var p : input.posters()) {
                String thumb = WebsiteMedia.safeImage(p.thumb().trim());
                String full = WebsiteMedia.safeImage(Objects.toString(p.full(), "").trim());
                if (full.isEmpty()) full = thumb;
                safePosters.add(Map.of("thumb", thumb, "full", full, "label", Objects.toString(p.label(), "").trim()));
            }
        }
        if (safeThumb.isEmpty() && !safePosters.isEmpty()) {
            safeThumb = safePosters.get(0).get("thumb");
        }

        List<String> aliases = input.aliases() == null ? List.of() : input.aliases().stream()
            .map(a -> Objects.toString(a, "").trim())
            .filter(a -> !a.isEmpty())
            .distinct()
            .limit(20)
            .toList();

        Map<String, String> specs = new LinkedHashMap<>();
        if (input.specs() != null) {
            input.specs().forEach((k, v) -> {
                String key = Objects.toString(k, "").trim();
                String val = Objects.toString(v, "").trim();
                if (!key.isEmpty() && !val.isEmpty() && key.length() <= 40) specs.put(key, val);
            });
        }

        String targetKind = "rental".equals(category) ? "market" : "market-catalog";
        Map<String, Object> existing = new LinkedHashMap<>();
        long version = 1;
        if (id != null) {
            var rows = db.queryForList("SELECT kind,payload,version FROM site_content WHERE id=? FOR UPDATE", id);
            if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "商品不存在，请刷新列表");
            String existingKind = Objects.toString(rows.get(0).get("kind"), "");
            if (!targetKind.equals(existingKind)) throw bad("暂不支持跨租赁/销售大类修改分类");
            version = ((Number) rows.get(0).get("version")).longValue();
            checkVersion(version, input.version());
            version++;
            existing = parse(Objects.toString(rows.get(0).get("payload"), "{}"));
        }

        String date = today();
        var payload = new LinkedHashMap<String, Object>(existing);
        payload.put("category", category);
        payload.put("name", input.name().trim());
        payload.put("model", Objects.toString(input.model(), "").trim().isEmpty() ? input.name().trim() : input.model().trim());
        payload.put("aliases", aliases);
        payload.put("brand", input.brand().trim());
        if (input.memory() != null) payload.put("memory", input.memory().intValueExact());
        else payload.remove("memory");
        payload.put("series", Objects.toString(input.series(), "").trim());
        payload.put("use", Objects.toString(input.use(), "").trim());
        payload.put("specs", specs);
        payload.put("imageUrl", safeThumb);
        payload.put("posters", safePosters);
        payload.put("sortOrder", input.sortOrder().intValueExact());
        payload.put("published", input.published());

        boolean priceChanged = false;
        if ("rental".equals(category)) {
            BigDecimal oldM8 = toDecimal(existing.get("monthly8"));
            BigDecimal oldHr = toDecimal(existing.get("hourly"));
            payload.put("monthly8", input.monthly8());
            payload.put("hourly", input.hourly());
            payload.put("rentalNote", Objects.toString(input.rentalNote(), "").trim());
            boolean m8Changed = id == null || !sameDecimal(oldM8, input.monthly8());
            boolean hrChanged = id == null || !sameDecimal(oldHr, input.hourly());
            priceChanged = m8Changed || hrChanged;
            payload.put("priceDate", priceChanged ? date : Objects.toString(existing.get("priceDate"), date));

            if (id == null) {
                id = "gpu-" + UUID.randomUUID();
                db.update("INSERT INTO site_content(id,kind,payload,version) VALUES(?,'market',?,1)", id, encode(payload));
            } else {
                db.update("UPDATE site_content SET payload=?,version=?,updated_at=CURRENT_TIMESTAMP(6) WHERE id=? AND kind='market'", encode(payload), version, id);
            }
            if (m8Changed) upsertHistoryPoint(id, "rental", "monthly8", "site", date, input.monthly8(), null, null, "fixed", "元/8卡·月", "site", id.startsWith("gpu-") ? "后台维护八卡月价" : "新增租赁报价");
            if (hrChanged) upsertHistoryPoint(id, "rental", "hourly", "site", date, input.hourly(), null, null, "fixed", "元/卡·时", "site", "后台维护小时参考价");
        } else {
            String oldMode = Objects.toString(existing.get("priceMode"), "");
            String oldUnit = Objects.toString(existing.get("priceUnit"), "");
            BigDecimal oldPrice = toDecimal(existing.get("price"));
            BigDecimal oldMin = toDecimal(existing.get("minPrice"));
            BigDecimal oldMax = toDecimal(existing.get("maxPrice"));
            String priceUnit = Objects.toString(input.priceUnit(), "").trim();
            if (priceUnit.isEmpty()) priceUnit = "server".equals(category) ? "元/台" : "memory".equals(category) ? "元/条" : "元/卡";
            String stockUnit = Objects.toString(input.stockUnit(), "").trim();
            if (stockUnit.isEmpty()) stockUnit = "memory".equals(category) ? "条" : "gpu".equals(category) ? "张" : "台";

            BigDecimal pVal = "fixed".equals(priceMode) ? input.price() : null;
            BigDecimal minVal = "range".equals(priceMode) ? input.minPrice() : null;
            BigDecimal maxVal = "range".equals(priceMode) ? input.maxPrice() : null;

            priceChanged = id == null
                || !Objects.equals(oldMode, priceMode)
                || !Objects.equals(oldUnit, priceUnit)
                || !sameDecimal(oldPrice, pVal)
                || !sameDecimal(oldMin, minVal)
                || !sameDecimal(oldMax, maxVal);

            payload.put("priceMode", priceMode);
            payload.put("price", pVal);
            payload.put("minPrice", minVal);
            payload.put("maxPrice", maxVal);
            payload.put("priceUnit", priceUnit);
            payload.put("stockQty", input.stockQty());
            payload.put("stockUnit", stockUnit);
            payload.put("priceDate", priceChanged ? date : Objects.toString(existing.get("priceDate"), date));

            if (id == null) {
                id = category + "-" + UUID.randomUUID();
                db.update("INSERT INTO site_content(id,kind,payload,version) VALUES(?,'market-catalog',?,1)", id, encode(payload));
            } else {
                db.update("UPDATE site_content SET payload=?,version=?,updated_at=CURRENT_TIMESTAMP(6) WHERE id=? AND kind='market-catalog'", encode(payload), version, id);
            }
            if (priceChanged) {
                upsertHistoryPoint(id, category, "sale", "site", date, pVal, minVal, maxVal, priceMode, priceUnit, "site", "后台维护报价");
            }
        }

        return normalizeCatalogItem(id, targetKind, payload, version, true);
    }

    @Transactional
    public void delete(String id, long version) {
        checkVersion(lock(id, "market"), version);
        db.update("DELETE FROM site_content WHERE id=? AND kind='market'", id);
        db.update("DELETE FROM site_market_price_history WHERE item_id=?", id);
    }

    @Transactional
    public void deleteCatalog(String id, long version) {
        var rows = db.queryForList("SELECT kind,version FROM site_content WHERE id=? AND kind IN ('market','market-catalog') FOR UPDATE", id);
        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "算力市场内容不存在，请刷新列表");
        checkVersion(((Number) rows.get(0).get("version")).longValue(), version);
        db.update("DELETE FROM site_content WHERE id=? AND kind IN ('market','market-catalog')", id);
        db.update("DELETE FROM site_market_price_history WHERE item_id=?", id);
    }

    @Transactional
    public Map<String, Object> saveSettings(SettingsInput input) {
        checkVersion(lock("market-settings", "market-settings"), input.version());
        var payload = new LinkedHashMap<String, Object>();
        payload.put("trafficRate", input.trafficRate());
        db.update("UPDATE site_content SET payload=?,version=version+1,updated_at=CURRENT_TIMESTAMP(6) WHERE id='market-settings' AND kind='market-settings'", encode(payload));
        return settings();
    }

    private void upsertHistoryPoint(String itemId, String category, String metric, String basis, String priceDate,
                                    BigDecimal price, BigDecimal minPrice, BigDecimal maxPrice, String priceStatus,
                                    String unit, String source, String note) {
        var existing = db.queryForList(
            "SELECT id,source,version FROM site_market_price_history WHERE item_id=? AND metric=? AND basis=? AND price_date=? FOR UPDATE",
            itemId, metric, basis, priceDate);
        if (existing.isEmpty()) {
            db.update(
                "INSERT INTO site_market_price_history(id,item_id,category,metric,basis,price_date,price,min_price,max_price,price_status,unit,source,note,version) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,1)",
                "ph-" + UUID.randomUUID(), itemId, category, metric, basis, priceDate, price, minPrice, maxPrice, priceStatus, unit, source, note);
        } else {
            String existingSource = Objects.toString(existing.get(0).get("source"), "site");
            if ("site".equals(source) && !"site".equals(existingSource)) {
                return;
            }
            db.update(
                "UPDATE site_market_price_history SET category=?,price=?,min_price=?,max_price=?,price_status=?,unit=?,source=?,note=?,version=version+1,updated_at=CURRENT_TIMESTAMP(6) WHERE id=?",
                category, price, minPrice, maxPrice, priceStatus, unit, source, note, existing.get(0).get("id"));
        }
    }

    private LocalDate parseIsoDate(String raw, String errMsg) {
        String trimmed = raw == null ? "" : raw.trim();
        if (!trimmed.matches("\\d{4}-\\d{2}-\\d{2}")) throw bad(errMsg);
        try {
            return LocalDate.parse(trimmed);
        } catch (Exception e) {
            throw bad(errMsg);
        }
    }

    private int keywordMatchScore(Map<String, Object> item, String rawKeyword) {
        String kw = norm(rawKeyword);
        if (kw.isEmpty()) return 0;
        String name = Objects.toString(item.get("name"), "");
        String model = Objects.toString(item.get("model"), "");
        List<String> primary = new ArrayList<>();
        primary.add(name);
        primary.add(model);
        if (item.get("aliases") instanceof List<?> list) {
            for (Object a : list) primary.add(Objects.toString(a, ""));
        }
        for (String text : primary) {
            if (norm(text).equals(kw)) return 100;
        }
        String boundaryRegex = "(?i)(?<![a-z0-9])" + java.util.regex.Pattern.quote(rawKeyword.trim()) + "(?![a-z0-9])";
        var boundaryPat = java.util.regex.Pattern.compile(boundaryRegex);
        for (String text : primary) {
            if (boundaryPat.matcher(text).find()) return 80;
        }
        for (String text : primary) {
            if (norm(text).contains(kw)) return 40;
        }
        var extraSpecs = new StringBuilder();
        if (item.get("specs") instanceof Map<?, ?> specsMap) {
            specsMap.values().forEach(v -> extraSpecs.append(' ').append(Objects.toString(v, "")));
        }
        String secondary = Objects.toString(item.get("id"), "") + " "
            + Objects.toString(item.get("brand"), "") + " "
            + Objects.toString(item.get("series"), "") + " "
            + Objects.toString(item.get("use"), "")
            + extraSpecs;
        return norm(secondary).contains(kw) ? 20 : 0;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> priceHistory(String keyword, String itemId, String category, String metricFilter, String fromStr, String toStr) {
        boolean hasKeyword = keyword != null && !keyword.trim().isEmpty();
        boolean hasItemId = itemId != null && !itemId.trim().isEmpty();
        if (hasKeyword == hasItemId) throw bad("请提供 keyword 或 itemId（二者选一）");

        String catFilter = category == null ? "" : category.trim();
        if (!catFilter.isEmpty() && !VALID_CATEGORIES.contains(catFilter)) throw bad("不支持的商品分类");

        String reqMetric = metricFilter == null ? "" : metricFilter.trim();
        if (!reqMetric.isEmpty() && !Set.of("monthly8", "hourly", "sale").contains(reqMetric)) {
            throw bad("不支持的价格口径，仅支持 monthly8、hourly 或 sale");
        }

        LocalDate toDate = (toStr == null || toStr.isBlank()) ? LocalDate.now(ZONE) : parseIsoDate(toStr, "日期格式请使用 YYYY-MM-DD");
        LocalDate fromDate = (fromStr == null || fromStr.isBlank()) ? toDate.minusDays(89) : parseIsoDate(fromStr, "日期格式请使用 YYYY-MM-DD");
        if (fromDate.isAfter(toDate)) throw bad("开始日期不能晚于结束日期");
        if (ChronoUnit.DAYS.between(fromDate, toDate) > 366) throw bad("单次查询跨度不能超过 366 天");

        @SuppressWarnings("unchecked")
        List<Map<String, Object>> allItems = (List<Map<String, Object>>) catalog(false).get("items");

        List<Map<String, Object>> matched;
        if (hasItemId) {
            String targetId = itemId.trim();
            matched = allItems.stream()
                .filter(it -> targetId.equals(it.get("id")) && (catFilter.isEmpty() || catFilter.equals(it.get("category"))))
                .toList();
            if (matched.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "未找到对应的已上架商品");
        } else {
            List<Map.Entry<Integer, Map<String, Object>>> scored = new ArrayList<>();
            for (var it : allItems) {
                if (!catFilter.isEmpty() && !catFilter.equals(it.get("category"))) continue;
                int score = keywordMatchScore(it, keyword);
                if (score > 0) scored.add(Map.entry(score, it));
            }
            scored.sort((a, b) -> Integer.compare(b.getKey(), a.getKey()));
            matched = scored.stream().map(Map.Entry::getValue).toList();
        }

        if (!reqMetric.isEmpty()) {
            matched = matched.stream().filter(it -> {
                boolean isRental = "rental".equals(it.get("category"));
                return isRental ? Set.of("monthly8", "hourly").contains(reqMetric) : "sale".equals(reqMetric);
            }).toList();
            if (hasItemId && matched.isEmpty()) {
                throw bad("该商品不支持所选价格口径");
            }
        }

        int totalMatched = matched.size();
        boolean truncated = hasKeyword && totalMatched > 8;
        List<Map<String, Object>> limited = truncated ? matched.subList(0, 8) : matched;

        String fromIso = fromDate.toString();
        String toIso = toDate.toString();

        List<Map<String, Object>> series = new ArrayList<>();
        for (var item : limited) {
            String id = Objects.toString(item.get("id"));
            String cat = Objects.toString(item.get("category"));
            List<String> metrics = !reqMetric.isEmpty() ? List.of(reqMetric)
                : "rental".equals(cat)
                    ? (hasItemId ? List.of("monthly8", "hourly") : List.of("monthly8"))
                    : List.of("sale");

            for (String metric : metrics) {
                var rows = db.query(
                    "SELECT price_date,price,min_price,max_price,price_status,unit,source,note,basis FROM site_market_price_history WHERE item_id=? AND metric=? AND price_date>=? AND price_date<=? ORDER BY basis ASC, price_date ASC",
                    (rs, i) -> {
                        var pt = new LinkedHashMap<String, Object>();
                        String basis = rs.getString("basis");
                        String source = rs.getString("source");
                        pt.put("date", rs.getString("price_date"));
                        pt.put("price", rs.getBigDecimal("price"));
                        pt.put("minPrice", rs.getBigDecimal("min_price"));
                        pt.put("maxPrice", rs.getBigDecimal("max_price"));
                        pt.put("priceStatus", rs.getString("price_status"));
                        pt.put("unit", rs.getString("unit"));
                        pt.put("source", source);
                        pt.put("label", "site".equals(source) ? "本站报价" : source);
                        pt.put("note", rs.getString("note"));
                        pt.put("basis", basis);
                        return pt;
                    }, id, metric, fromIso, toIso);

                Map<String, Set<String>> basisUnits = new LinkedHashMap<>();
                for (var pt : rows) {
                    String basis = Objects.toString(pt.get("basis"), "site");
                    basisUnits.computeIfAbsent(basis, k -> new LinkedHashSet<>()).add(Objects.toString(pt.get("unit"), ""));
                }

                Map<String, List<Map<String, Object>>> byBasis = new LinkedHashMap<>();
                for (var pt : rows) {
                    String basis = Objects.toString(pt.remove("basis"), "site");
                    String ptUnit = Objects.toString(pt.get("unit"), "");
                    String groupKey = basisUnits.getOrDefault(basis, Set.of()).size() > 1 ? basis + "|" + ptUnit : basis;
                    byBasis.computeIfAbsent(groupKey, k -> new ArrayList<>()).add(pt);
                }
                if (byBasis.isEmpty()) {
                    byBasis.put("site", List.of());
                }

                for (var entry : byBasis.entrySet()) {
                    String rawKey = entry.getKey();
                    int sep = rawKey.indexOf('|');
                    String basis = sep >= 0 ? rawKey.substring(0, sep) : rawKey;
                    String groupUnit = !entry.getValue().isEmpty()
                        ? Objects.toString(entry.getValue().get(0).get("unit"), "")
                        : (sep >= 0 ? rawKey.substring(sep + 1) : "");
                    var s = new LinkedHashMap<String, Object>();
                    s.put("itemId", id);
                    s.put("category", cat);
                    s.put("name", item.get("name"));
                    s.put("brand", item.get("brand"));
                    s.put("memory", item.get("memory"));
                    s.put("metric", metric);
                    s.put("metricLabel", "monthly8".equals(metric) ? "八卡包月" : "hourly".equals(metric) ? "单卡小时" : "挂牌报价");
                    s.put("basis", basis);
                    String defaultUnit = "monthly8".equals(metric) ? "元/8卡·月" : "hourly".equals(metric) ? "元/卡·时" : Objects.toString(item.get("priceUnit"), "元");
                    String unit = groupUnit.isEmpty() ? defaultUnit : groupUnit;
                    s.put("unit", unit);
                    var currentQuote = new LinkedHashMap<String, Object>();
                    if ("hourly".equals(metric)) {
                        currentQuote.put("priceMode", "fixed");
                        currentQuote.put("price", item.get("hourly"));
                        currentQuote.put("unit", "元/卡·时");
                    } else {
                        currentQuote.put("priceMode", item.get("priceMode"));
                        currentQuote.put("price", item.get("price"));
                        currentQuote.put("minPrice", item.get("minPrice"));
                        currentQuote.put("maxPrice", item.get("maxPrice"));
                        currentQuote.put("unit", defaultUnit);
                    }
                    currentQuote.put("priceDate", item.get("priceDate"));
                    s.put("currentQuote", currentQuote);
                    s.put("points", entry.getValue());
                    series.add(s);
                }
            }
        }

        var result = new LinkedHashMap<String, Object>();
        result.put("from", fromIso);
        result.put("to", toIso);
        result.put("matchedCount", totalMatched);
        result.put("truncated", truncated);
        result.put("series", series);
        return result;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> adminPriceHistory(String itemId) {
        var itemRows = db.queryForList("SELECT kind,payload,version FROM site_content WHERE id=? AND kind IN ('market','market-catalog')", itemId);
        if (itemRows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "算力市场商品不存在");
        var item = normalizeCatalogItem(itemId, Objects.toString(itemRows.get(0).get("kind")), parse(Objects.toString(itemRows.get(0).get("payload"), "{}")), ((Number) itemRows.get(0).get("version")).longValue(), true);
        var points = db.query(
            "SELECT id,metric,basis,price_date,price,min_price,max_price,price_status,unit,source,note,version FROM site_market_price_history WHERE item_id=? ORDER BY price_date DESC, metric ASC, basis ASC LIMIT 500",
            (rs, i) -> {
                var pt = new LinkedHashMap<String, Object>();
                pt.put("id", rs.getString("id"));
                pt.put("metric", rs.getString("metric"));
                pt.put("basis", rs.getString("basis"));
                pt.put("date", rs.getString("price_date"));
                pt.put("price", rs.getBigDecimal("price"));
                pt.put("minPrice", rs.getBigDecimal("min_price"));
                pt.put("maxPrice", rs.getBigDecimal("max_price"));
                pt.put("priceStatus", rs.getString("price_status"));
                pt.put("unit", rs.getString("unit"));
                pt.put("source", rs.getString("source"));
                pt.put("note", rs.getString("note"));
                pt.put("version", rs.getLong("version"));
                return pt;
            }, itemId);
        return Map.of("item", item, "points", points);
    }

    private record NormalizedPoint(String date, String metric, String basis, BigDecimal price, BigDecimal minPrice,
                                   BigDecimal maxPrice, String priceStatus, String unit, String source, String note) {}

    private NormalizedPoint validatePoint(Map<String, Object> item, PricePointInput input) {
        String date = parseIsoDate(input.date(), "点位日期格式请使用 YYYY-MM-DD").toString();
        String category = Objects.toString(item.get("category"), "server");
        String defaultMetric = "rental".equals(category) ? "monthly8" : "sale";
        String metric = Objects.toString(input.metric(), "").trim();
        if (metric.isEmpty()) metric = defaultMetric;
        if ("rental".equals(category) && !Set.of("monthly8", "hourly").contains(metric)) throw bad("租赁商品仅支持 monthly8 或 hourly 口径");
        if (!"rental".equals(category) && !"sale".equals(metric)) throw bad("销售商品仅支持 sale 口径");

        String basis = Objects.toString(input.basis(), "").trim();
        if (basis.isEmpty()) basis = "site";

        String status = Objects.toString(input.priceStatus(), "").trim();
        if (status.isEmpty()) status = input.price() != null ? "fixed" : "unquoted";
        if (!VALID_PRICE_MODES.contains(status)) throw bad("点位状态无效");

        BigDecimal price = "fixed".equals(status) ? input.price() : null;
        BigDecimal minPrice = "range".equals(status) ? input.minPrice() : null;
        BigDecimal maxPrice = "range".equals(status) ? input.maxPrice() : null;
        if ("fixed".equals(status) && price == null) throw bad("固定价点位必须提供价格");
        if ("range".equals(status) && (minPrice == null || maxPrice == null || minPrice.compareTo(maxPrice) > 0)) {
            throw bad("区间点位必须提供有效的最低价和最高价");
        }

        String unit = Objects.toString(input.unit(), "").trim();
        if (unit.isEmpty()) {
            unit = "monthly8".equals(metric) ? "元/8卡·月" : "hourly".equals(metric) ? "元/卡·时" : Objects.toString(item.get("priceUnit"), "元");
        }
        String source = Objects.toString(input.source(), "").trim();
        if (source.isEmpty()) source = "site";
        String note = Objects.toString(input.note(), "").trim();
        return new NormalizedPoint(date, metric, basis, price, minPrice, maxPrice, status, unit, source, note);
    }

    @Transactional
    public Map<String, Object> addPriceHistory(String itemId, List<PricePointInput> inputs) {
        if (inputs == null || inputs.isEmpty() || inputs.size() > 100) throw bad("请提供 1 至 100 条价格点位");
        var itemRows = db.queryForList("SELECT kind,payload,version FROM site_content WHERE id=? AND kind IN ('market','market-catalog') FOR UPDATE", itemId);
        if (itemRows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "算力市场商品不存在");
        var item = normalizeCatalogItem(itemId, Objects.toString(itemRows.get(0).get("kind")), parse(Objects.toString(itemRows.get(0).get("payload"), "{}")), ((Number) itemRows.get(0).get("version")).longValue(), true);
        String category = Objects.toString(item.get("category"));

        int inserted = 0;
        int unchanged = 0;
        for (var rawInput : inputs) {
            var p = validatePoint(item, rawInput);
            var existing = db.queryForList(
                "SELECT id,price,min_price,max_price,price_status,unit,source,note FROM site_market_price_history WHERE item_id=? AND metric=? AND basis=? AND price_date=? FOR UPDATE",
                itemId, p.metric(), p.basis(), p.date());
            if (existing.isEmpty()) {
                db.update(
                    "INSERT INTO site_market_price_history(id,item_id,category,metric,basis,price_date,price,min_price,max_price,price_status,unit,source,note,version) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,1)",
                    "ph-" + UUID.randomUUID(), itemId, category, p.metric(), p.basis(), p.date(), p.price(), p.minPrice(), p.maxPrice(), p.priceStatus(), p.unit(), p.source(), p.note());
                inserted++;
            } else {
                var row = existing.get(0);
                boolean identical = sameDecimal((BigDecimal) row.get("price"), p.price())
                    && sameDecimal((BigDecimal) row.get("min_price"), p.minPrice())
                    && sameDecimal((BigDecimal) row.get("max_price"), p.maxPrice())
                    && Objects.equals(row.get("price_status"), p.priceStatus())
                    && Objects.equals(row.get("unit"), p.unit())
                    && Objects.equals(row.get("source"), p.source())
                    && Objects.equals(row.get("note"), p.note());
                if (!identical) {
                    throw new ResponseStatusException(HttpStatus.CONFLICT, "日期 " + p.date() + " 已存在不同价格点位，请使用编辑更新");
                }
                unchanged++;
            }
        }
        return Map.of("inserted", inserted, "unchanged", unchanged, "points", adminPriceHistory(itemId).get("points"));
    }

    @Transactional
    public Map<String, Object> updatePriceHistory(String itemId, PricePointInput input) {
        var itemRows = db.queryForList("SELECT kind,payload,version FROM site_content WHERE id=? AND kind IN ('market','market-catalog')", itemId);
        if (itemRows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "算力市场商品不存在");
        var item = normalizeCatalogItem(itemId, Objects.toString(itemRows.get(0).get("kind")), parse(Objects.toString(itemRows.get(0).get("payload"), "{}")), ((Number) itemRows.get(0).get("version")).longValue(), true);
        var p = validatePoint(item, input);
        var existing = db.queryForList(
            "SELECT id,version FROM site_market_price_history WHERE item_id=? AND metric=? AND basis=? AND price_date=? FOR UPDATE",
            itemId, p.metric(), p.basis(), p.date());
        if (existing.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "该日期的价格点位不存在");
        long actual = ((Number) existing.get(0).get("version")).longValue();
        checkVersion(actual, input.version());
        db.update(
            "UPDATE site_market_price_history SET price=?,min_price=?,max_price=?,price_status=?,unit=?,source=?,note=?,version=version+1,updated_at=CURRENT_TIMESTAMP(6) WHERE id=?",
            p.price(), p.minPrice(), p.maxPrice(), p.priceStatus(), p.unit(), p.source(), p.note(), existing.get(0).get("id"));
        return adminPriceHistory(itemId);
    }

    @Transactional
    public void seed() {
        seedV1();
        seedV2();
        seedV3();
        seedV4();
    }

    private void seedV1() {
        if (db.queryForObject("SELECT COUNT(*) FROM site_metadata WHERE name='gpu-market-v1'", Integer.class) > 0) return;
        try (var input = new ClassPathResource("seed-market.json").getInputStream()) {
            var seed = json.readTree(input);
            for (var row : seed.path("market")) {
                var payload = json.convertValue(row, new TypeReference<LinkedHashMap<String, Object>>() {});
                String id = (String) payload.remove("id");
                if (db.queryForObject("SELECT COUNT(*) FROM site_content WHERE id=?", Integer.class, id) == 0) {
                    db.update("INSERT INTO site_content(id,kind,payload,version) VALUES(?,'market',?,1)", id, encode(payload));
                }
            }
            if (db.queryForObject("SELECT COUNT(*) FROM site_content WHERE id='market-settings'", Integer.class) == 0) {
                db.update("INSERT INTO site_content(id,kind,payload,version) VALUES('market-settings','market-settings',?,1)", encode(seed.path("settings")));
            }
            db.update("INSERT INTO site_metadata(name,content_value) VALUES('gpu-market-v1','complete')");
        } catch (java.io.IOException e) {
            throw new IllegalStateException("算力市场初始数据无法读取", e);
        }
    }

    private void seedV2() {
        var metaRows = db.queryForList("SELECT content_value FROM site_metadata WHERE name='gpu-market-v2' FOR UPDATE", String.class);
        if (!metaRows.isEmpty()) return;
        try (var input = new ClassPathResource("seed-market-catalog.json").getInputStream()) {
            var seed = json.readTree(input);
            var rentalMeta = seed.path("rentalMeta");
            if (rentalMeta.isObject()) {
                var fields = rentalMeta.fields();
                while (fields.hasNext()) {
                    var entry = fields.next();
                    String id = entry.getKey();
                    var rows = db.queryForList("SELECT kind,payload FROM site_content WHERE id=? FOR UPDATE", id);
                    if (!rows.isEmpty() && "market".equals(rows.get(0).get("kind"))) {
                        var payload = parse(Objects.toString(rows.get(0).get("payload"), "{}"));
                        var metaMap = json.convertValue(entry.getValue(), new TypeReference<LinkedHashMap<String, Object>>() {});
                        metaMap.forEach((k, v) -> payload.putIfAbsent(k, v));
                        db.update("UPDATE site_content SET payload=? WHERE id=? AND kind='market'", encode(payload), id);
                    }
                }
            }

            // Record initial baseline history for existing rental items if missing
            for (var rental : list(true)) {
                String id = Objects.toString(rental.get("id"));
                String date = Objects.toString(rental.get("priceDate"), "2026-11-20");
                if (date.isBlank()) date = "2026-11-20";
                BigDecimal m8 = toDecimal(rental.get("monthly8"));
                BigDecimal hr = toDecimal(rental.get("hourly"));
                if (m8 != null) seedHistoryIfAbsent(id, "rental", "monthly8", "site", date, m8, "fixed", "元/8卡·月", "挂牌基准价");
                if (hr != null) seedHistoryIfAbsent(id, "rental", "hourly", "site", date, hr, "fixed", "元/卡·时", "参考基准价");
            }

            for (var row : seed.path("items")) {
                var payload = json.convertValue(row, new TypeReference<LinkedHashMap<String, Object>>() {});
                String id = Objects.toString(payload.remove("id"), "");
                if (id.isEmpty()) throw new IllegalStateException("算力目录种子缺少 ID");
                var existing = db.queryForList("SELECT kind FROM site_content WHERE id=? FOR UPDATE", id);
                if (!existing.isEmpty()) {
                    if (!"market-catalog".equals(existing.get(0).get("kind"))) {
                        throw new IllegalStateException("算力目录 ID 冲突: " + id);
                    }
                    continue;
                }
                db.update("INSERT INTO site_content(id,kind,payload,version) VALUES(?,'market-catalog',?,1)", id, encode(payload));
                String category = Objects.toString(payload.get("category"), "server");
                String mode = Objects.toString(payload.get("priceMode"), "unquoted");
                String unit = Objects.toString(payload.get("priceUnit"), "元");
                String date = Objects.toString(payload.get("priceDate"), "2026-12-07");
                BigDecimal price = "fixed".equals(mode) ? toDecimal(payload.get("price")) : null;
                seedHistoryIfAbsent(id, category, "sale", "site", date, price, mode, unit, "fixed".equals(mode) ? "挂牌基准价" : "暂未报价");
            }
            db.update("INSERT INTO site_metadata(name,content_value) VALUES('gpu-market-v2','complete')");
        } catch (java.io.IOException e) {
            throw new IllegalStateException("算力多品类目录初始数据无法读取", e);
        }
    }

    private static boolean isGenericPosterUrl(Object value) {
        String s = Objects.toString(value, "");
        return s.contains("poster-warranty-3y") || s.contains("poster-lab-coop") || s.contains("poster-gpu-scenes");
    }

    private void seedV3() {
        var metaRows = db.queryForList("SELECT content_value FROM site_metadata WHERE name='gpu-market-v3' FOR UPDATE", String.class);
        if (!metaRows.isEmpty()) return;
        var rows = db.queryForList("SELECT id,kind,payload FROM site_content WHERE kind IN ('market','market-catalog') FOR UPDATE");
        for (var row : rows) {
            String id = Objects.toString(row.get("id"), "");
            String kind = Objects.toString(row.get("kind"), "");
            var payload = parse(Objects.toString(row.get("payload"), "{}"));
            boolean changed = false;
            if (isGenericPosterUrl(payload.get("imageUrl"))) {
                payload.put("imageUrl", "");
                changed = true;
            }
            if (payload.get("posters") instanceof List<?> list) {
                var filtered = new ArrayList<Object>();
                for (Object entry : list) {
                    if (entry instanceof Map<?, ?> map && (isGenericPosterUrl(map.get("thumb")) || isGenericPosterUrl(map.get("full")))) {
                        changed = true;
                        continue;
                    }
                    filtered.add(entry);
                }
                if (changed) payload.put("posters", filtered);
            }
            if (changed) {
                db.update("UPDATE site_content SET payload=? WHERE id=? AND kind=?", encode(payload), id, kind);
            }
        }
        db.update("INSERT INTO site_metadata(name,content_value) VALUES('gpu-market-v3','complete')");
    }

    private void seedV4() {
        var metaRows = db.queryForList("SELECT content_value FROM site_metadata WHERE name='gpu-market-v4' FOR UPDATE", String.class);
        if (!metaRows.isEmpty()) return;
        Map<String, Map.Entry<String, String>> staleNotes = Map.of(
            "gpu-5090", Map.entry(
                "八卡整机月租参考 ¥16,500（近期参考约 1.6w/月），支持 1–8 卡灵活租赁，实际价格请询价。",
                "支持 1–8 卡灵活租赁，实时报价与档期请以页面试算及顾问确认为准。"
            ),
            "gpu-pro6000d", Map.entry(
                "八卡整机月租基准 ¥40,000（近期参考约 3.5w/月起），具体档期与报价请咨询确认。",
                "支持按项目档期整机或分卡租赁，具体档期与成交价请咨询确认。"
            )
        );
        for (var entry : staleNotes.entrySet()) {
            var rows = db.queryForList("SELECT payload FROM site_content WHERE id=? AND kind='market' FOR UPDATE", entry.getKey());
            if (!rows.isEmpty()) {
                var payload = parse(Objects.toString(rows.get(0).get("payload"), "{}"));
                if (Objects.equals(entry.getValue().getKey(), payload.get("rentalNote"))) {
                    payload.put("rentalNote", entry.getValue().getValue());
                    db.update("UPDATE site_content SET payload=? WHERE id=? AND kind='market'", encode(payload), entry.getKey());
                }
            }
        }
        db.update("INSERT INTO site_metadata(name,content_value) VALUES('gpu-market-v4','complete')");
    }

    private void seedHistoryIfAbsent(String itemId, String category, String metric, String basis, String date,
                                     BigDecimal price, String status, String unit, String note) {
        Integer count = db.queryForObject(
            "SELECT COUNT(*) FROM site_market_price_history WHERE item_id=? AND metric=? AND basis=? AND price_date=?",
            Integer.class, itemId, metric, basis, date);
        if (count != null && count == 0) {
            db.update(
                "INSERT INTO site_market_price_history(id,item_id,category,metric,basis,price_date,price,min_price,max_price,price_status,unit,source,note,version) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,1)",
                "ph-" + UUID.randomUUID(), itemId, category, metric, basis, date, price, null, null, status, unit, "site", note);
        }
    }
}
