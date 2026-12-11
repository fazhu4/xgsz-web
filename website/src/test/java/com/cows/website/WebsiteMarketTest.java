package com.cows.website;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = {"spring.datasource.url=jdbc:h2:mem:market-tests;MODE=MySQL;DB_CLOSE_DELAY=-1"})
@AutoConfigureMockMvc
class WebsiteMarketTest {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate db;
    @Autowired ApplicationRunner seed;

    ObjectNode input() {
        return json.createObjectNode().put("name", "测试 GPU").put("brand", "测试品牌").put("memory", 128)
            .put("monthly8", 12345).put("hourly", 3.25).put("series", "训练卡").put("use", "本地验证")
            .put("sortOrder", 20).put("published", true).put("version", 0);
    }

    ObjectNode catalogServerInput() {
        var node = json.createObjectNode();
        node.put("category", "server").put("name", "测试整机 8卡").put("model", "TEST-8X")
            .put("brand", "NVIDIA / 测试").put("memory", 96).put("series", "GPU 整机")
            .put("use", "测试配置").put("priceMode", "fixed").put("price", 880000)
            .put("priceUnit", "元/台").put("stockQty", 2).put("stockUnit", "台")
            .put("imageUrl", "/assets/posters/poster-5090-8x-thumb.jpg")
            .put("sortOrder", 50).put("published", true).put("version", 0);
        node.putArray("aliases").add("test-8x");
        return node;
    }

    JsonNode read(String url) throws Exception {
        return json.readTree(mvc.perform(get(url).with(user("owner"))).andExpect(status().isOk()).andReturn().getResponse().getContentAsString()).path("data");
    }

    JsonNode create(ObjectNode body) throws Exception {
        return json.readTree(mvc.perform(post("/api/admin/market").with(user("owner")).with(csrf()).contentType("application/json").content(body.toString())).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString()).path("data");
    }

    @Test
    void publicContentIncludesLegacyMarketAndUnifiedCatalog() throws Exception {
        var data = read("/api/public/content");
        assertTrue(data.path("market").isArray());
        assertEquals(13, data.path("market").size());
        assertTrue(java.util.stream.StreamSupport.stream(data.path("market").spliterator(), false)
            .anyMatch(x -> x.path("id").asText().equals("gpu-4090d") && x.path("monthly8").asInt() == 7300));
        assertTrue(data.path("marketSettings").has("trafficRate"));
        assertFalse(data.path("market").toString().contains("costPrice"));

        var catalog = data.path("marketCatalog");
        assertEquals(6, catalog.path("categories").size());
        var items = catalog.path("items");
        assertEquals(51, items.size());
        assertFalse(items.get(0).has("version"));
        assertTrue(java.util.stream.StreamSupport.stream(items.spliterator(), false)
            .anyMatch(x -> x.path("id").asText().equals("server-a800") && x.path("priceMode").asText().equals("unquoted")));
        assertFalse(items.toString().contains("poster-warranty-3y"));
    }

    @Test
    void seedV3StripsLegacyWarrantyPostersFromExistingRows() throws Exception {
        var before = db.queryForObject("SELECT payload FROM site_content WHERE id='server-h200-pcie' AND kind='market-catalog'", String.class);
        try {
            var dirty = (ObjectNode) json.readTree(before);
            dirty.put("imageUrl", "/assets/posters/poster-warranty-3y-thumb.jpg");
            dirty.putArray("posters").addObject()
                .put("thumb", "/assets/posters/poster-warranty-3y-thumb.jpg")
                .put("full", "/assets/posters/poster-warranty-3y-full.jpg")
                .put("label", "三年整机质保与定制方案");
            db.update("UPDATE site_content SET payload=? WHERE id='server-h200-pcie' AND kind='market-catalog'", dirty.toString());
            db.update("DELETE FROM site_metadata WHERE name='gpu-market-v3'");

            seed.run(null);

            var cleaned = json.readTree(db.queryForObject("SELECT payload FROM site_content WHERE id='server-h200-pcie' AND kind='market-catalog'", String.class));
            assertEquals("", cleaned.path("imageUrl").asText());
            assertEquals(0, cleaned.path("posters").size());
        } finally {
            db.update("UPDATE site_content SET payload=? WHERE id='server-h200-pcie' AND kind='market-catalog'", before);
            if (db.queryForObject("SELECT COUNT(*) FROM site_metadata WHERE name='gpu-market-v3'", Integer.class) == 0) {
                db.update("INSERT INTO site_metadata(name,content_value) VALUES('gpu-market-v3','complete')");
            }
        }
    }

    @Test
    void authenticationAndCsrfAreRequired() throws Exception {
        mvc.perform(get("/api/admin/market")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/admin/market/catalog")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/admin/market/gpu-5090/price-history")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/admin/market").with(user("owner")).contentType("application/json").content(input().toString())).andExpect(status().isForbidden());
        mvc.perform(post("/api/admin/market/catalog").with(user("owner")).contentType("application/json").content(catalogServerInput().toString())).andExpect(status().isForbidden());
        mvc.perform(put("/api/admin/market-settings").with(user("owner")).contentType("application/json").content("{}")).andExpect(status().isForbidden());
    }

    @Test
    void createEditUnpublishAndDeletePersistWithVersionProtection() throws Exception {
        var item = create(input());
        String id = item.path("id").asText();
        assertEquals(1, item.path("version").asInt());
        assertTrue(db.queryForObject("SELECT payload FROM site_content WHERE id=? AND kind='market'", String.class, id).contains("测试 GPU"));
        var edit = input().put("version", 1).put("monthly8", 16000).put("published", false);
        mvc.perform(put("/api/admin/market/" + id).with(user("owner")).with(csrf()).contentType("application/json").content(edit.toString()))
            .andExpect(status().isOk()).andExpect(jsonPath("$.data.version").value(2));
        assertFalse(read("/api/public/content").path("market").toString().contains(id));
        assertTrue(read("/api/admin/market").toString().contains(id));
        mvc.perform(put("/api/admin/market/" + id).with(user("owner")).with(csrf()).contentType("application/json").content(edit.toString())).andExpect(status().isConflict());
        mvc.perform(delete("/api/admin/market/" + id + "?version=1").with(user("owner")).with(csrf())).andExpect(status().isConflict());
        mvc.perform(delete("/api/admin/market/" + id + "?version=2").with(user("owner")).with(csrf())).andExpect(status().isOk());
        assertEquals(0, db.queryForObject("SELECT COUNT(*) FROM site_content WHERE id=?", Integer.class, id));
        assertEquals(0, db.queryForObject("SELECT COUNT(*) FROM site_market_price_history WHERE item_id=?", Integer.class, id));
    }

    @Test
    void legacyRentalSavePreservesCatalogMetadata() throws Exception {
        var before = java.util.stream.StreamSupport.stream(read("/api/admin/market/catalog").path("items").spliterator(), false)
            .filter(x -> "gpu-5090".equals(x.path("id").asText())).findFirst().orElseThrow();
        long ver = before.path("version").asLong();
        String oldImage = before.path("imageUrl").asText();
        assertFalse(oldImage.isEmpty());

        var edit = json.createObjectNode()
            .put("name", before.path("name").asText())
            .put("brand", before.path("brand").asText())
            .put("memory", before.path("memory").asInt())
            .put("monthly8", before.path("monthly8").asDouble())
            .put("hourly", before.path("hourly").asDouble())
            .put("series", before.path("series").asText())
            .put("use", before.path("use").asText())
            .put("sortOrder", before.path("sortOrder").asInt())
            .put("published", true)
            .put("version", ver);
        mvc.perform(put("/api/admin/market/gpu-5090").with(user("owner")).with(csrf()).contentType("application/json").content(edit.toString()))
            .andExpect(status().isOk());

        var after = java.util.stream.StreamSupport.stream(read("/api/admin/market/catalog").path("items").spliterator(), false)
            .filter(x -> "gpu-5090".equals(x.path("id").asText())).findFirst().orElseThrow();
        assertEquals(oldImage, after.path("imageUrl").asText());
        assertTrue(after.path("posters").size() > 0);
        assertTrue(after.path("aliases").size() > 0);
    }

    @Test
    void catalogCrudAndPriceHistoryLifecycle() throws Exception {
        var created = json.readTree(mvc.perform(post("/api/admin/market/catalog").with(user("owner")).with(csrf())
            .contentType("application/json").content(catalogServerInput().toString()))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString()).path("data");
        String id = created.path("id").asText();
        assertEquals(1, created.path("version").asInt());

        // Creating priced item records today's baseline point
        var history1 = read("/api/admin/market/" + id + "/price-history").path("points");
        assertEquals(1, history1.size());
        assertEquals(880000, history1.get(0).path("price").asInt());

        // Updating non-price field does NOT add or alter history points
        var descEdit = catalogServerInput().put("use", "仅修改描述").put("version", 1);
        mvc.perform(put("/api/admin/market/catalog/" + id).with(user("owner")).with(csrf()).contentType("application/json").content(descEdit.toString()))
            .andExpect(status().isOk()).andExpect(jsonPath("$.data.version").value(2));
        assertEquals(1, read("/api/admin/market/" + id + "/price-history").path("points").size());

        // Adding historical points idempotently + conflict check
        String batch = "[{\"date\":\"2026-11-01\",\"price\":920000,\"source\":\"site\",\"note\":\"历史调价\"},{\"date\":\"2026-11-15\",\"price\":900000,\"source\":\"site\",\"note\":\"历史调价\"}]";
        mvc.perform(post("/api/admin/market/" + id + "/price-history").with(user("owner")).with(csrf()).contentType("application/json").content(batch))
            .andExpect(status().isCreated()).andExpect(jsonPath("$.data.inserted").value(2));
        // Idempotent retry
        mvc.perform(post("/api/admin/market/" + id + "/price-history").with(user("owner")).with(csrf()).contentType("application/json").content(batch))
            .andExpect(status().isCreated()).andExpect(jsonPath("$.data.unchanged").value(2));
        // Conflicting value on same date -> 409
        mvc.perform(post("/api/admin/market/" + id + "/price-history").with(user("owner")).with(csrf()).contentType("application/json")
            .content("[{\"date\":\"2026-11-01\",\"price\":910000,\"source\":\"site\"}]"))
            .andExpect(status().isConflict());

        // Switching to unquoted records null price point
        var unquoteEdit = catalogServerInput().put("priceMode", "unquoted").putNull("price").put("version", 2);
        mvc.perform(put("/api/admin/market/catalog/" + id).with(user("owner")).with(csrf()).contentType("application/json").content(unquoteEdit.toString()))
            .andExpect(status().isOk()).andExpect(jsonPath("$.data.priceMode").value("unquoted"));
        var pub = read("/api/public/market/price-history?itemId=" + id);
        var pts = pub.path("series").get(0).path("points");
        assertEquals(3, pts.size());
        assertTrue(pts.get(2).path("price").isNull());
        assertEquals("unquoted", pts.get(2).path("priceStatus").asText());

        // Deleting removes item and its history
        mvc.perform(delete("/api/admin/market/catalog/" + id + "?version=3").with(user("owner")).with(csrf())).andExpect(status().isOk());
        assertEquals(0, db.queryForObject("SELECT COUNT(*) FROM site_market_price_history WHERE item_id=?", Integer.class, id));
    }

    @Test
    void priceHistorySearchMatchesKeywordsAndValidatesParams() throws Exception {
        var r5090 = read("/api/public/market/price-history?keyword=5090");
        assertTrue(r5090.path("series").size() >= 3);
        var rh20 = read("/api/public/market/price-history?keyword=h20");
        assertEquals(8, rh20.path("series").size());
        // First 6 series for H20 must be exact/boundary H20 items (before H200)
        for (int i = 0; i < 6; i++) {
            assertFalse(rh20.path("series").get(i).path("name").asText().contains("200"),
                "Expected real H20 item before H200 at index " + i);
        }

        mvc.perform(get("/api/public/market/price-history")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/public/market/price-history?keyword=5090&itemId=gpu-5090")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/public/market/price-history?itemId=missing-id")).andExpect(status().isNotFound());
        mvc.perform(get("/api/public/market/price-history?keyword=5090&from=2025-01-01&to=2026-12-01")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/public/market/price-history?keyword=5090&metric=unknown")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/public/market/price-history?itemId=gpu-5090&metric=sale")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/public/market/price-history?keyword=5090&from=+10000-01-01&to=+10000-01-02")).andExpect(status().isBadRequest());

        var badPoster = catalogServerInput().put("imageUrl", "/assets/posters/..");
        mvc.perform(post("/api/admin/market/catalog").with(user("owner")).with(csrf()).contentType("application/json").content(badPoster.toString()))
            .andExpect(status().isBadRequest());

        var nullPoster = catalogServerInput();
        nullPoster.putArray("posters").addNull();
        mvc.perform(post("/api/admin/market/catalog").with(user("owner")).with(csrf()).contentType("application/json").content(nullPoster.toString()))
            .andExpect(status().isBadRequest());
    }

    @Test
    void deletingAllModelsDoesNotRestoreThemOnRestart() throws Exception {
        var original = db.queryForList("SELECT id,kind,payload,version FROM site_content WHERE kind IN ('market','market-catalog')");
        try {
            db.update("DELETE FROM site_content WHERE kind IN ('market','market-catalog')");
            seed.run(null);
            assertEquals(0, read("/api/public/content").path("market").size());
            assertEquals(0, read("/api/public/content").path("marketCatalog").path("items").size());
        } finally {
            for (var row : original) {
                db.update("INSERT INTO site_content(id,kind,payload,version) VALUES(?,?,?,?)",
                    row.get("id"), row.get("kind"), row.get("payload"), row.get("version"));
            }
        }
    }

    @Test
    void rejectsInvalidPricesMemoryAndMissingPublicationState() throws Exception {
        for (var body : new ObjectNode[]{input().put("monthly8", -1), input().put("hourly", 1.234), input().put("memory", 0), input().put("name", " "), input().put("sortOrder", -1), input().putNull("published")})
            mvc.perform(post("/api/admin/market").with(user("owner")).with(csrf()).contentType("application/json").content(body.toString())).andExpect(status().isBadRequest());
    }

    @Test
    void trafficSettingsPersistAndRejectStaleOrInvalidUpdates() throws Exception {
        var old = read("/api/public/content").path("marketSettings");
        long version = old.path("version").asLong();
        mvc.perform(put("/api/admin/market-settings").with(user("owner")).with(csrf()).contentType("application/json").content("{\"trafficRate\":1.25,\"version\":" + version + "}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.data.trafficRate").value(1.25));
        assertEquals(1.25, read("/api/public/content").path("marketSettings").path("trafficRate").asDouble());
        mvc.perform(put("/api/admin/market-settings").with(user("owner")).with(csrf()).contentType("application/json").content("{\"trafficRate\":2,\"version\":" + version + "}"))
            .andExpect(status().isConflict());
        mvc.perform(put("/api/admin/market-settings").with(user("owner")).with(csrf()).contentType("application/json").content("{\"trafficRate\":-1,\"version\":" + (version + 1) + "}"))
            .andExpect(status().isBadRequest());
    }

    @Test
    void historyRetainsHistoricalUnitAndMatchesSpecsKeywordsAndCleansStaleRentalNotes() throws Exception {
        var rSpecs = json.readTree(mvc.perform(get("/api/public/market/price-history").queryParam("keyword", "2T 内存")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString()).path("data");
        assertTrue(rSpecs.path("series").size() > 0, "Expected specs/use keyword '2T 内存' to match in price-history");

        var catalog = read("/api/public/content").path("marketCatalog").path("items");
        String note5090 = "";
        for (var item : catalog) {
            if ("gpu-5090".equals(item.path("id").asText())) note5090 = item.path("rentalNote").asText("");
        }
        assertFalse(note5090.contains("16,500"), "Expected stale hardcoded price removed from gpu-5090 rentalNote");

        var created = json.readTree(mvc.perform(post("/api/admin/market/catalog").with(user("owner")).with(csrf()).contentType("application/json")
            .content(catalogServerInput().put("name", "单位切换卡").put("priceUnit", "元/卡").put("price", 50000).toString()))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString()).path("data");
        String cid = created.path("id").asText();
        try {
            db.update("UPDATE site_market_price_history SET price_date='2026-10-01' WHERE item_id=?", cid);
            var updatePayload = catalogServerInput().put("name", "单位切换卡").put("priceUnit", "元/模组").put("price", 400000).put("version", 1);
            mvc.perform(put("/api/admin/market/catalog/" + cid).with(user("owner")).with(csrf()).contentType("application/json").content(updatePayload.toString()))
                .andExpect(status().isOk());
            var oldRange = read("/api/public/market/price-history?itemId=" + cid + "&from=2026-09-25&to=2026-10-10");
            assertEquals("元/卡", oldRange.path("series").get(0).path("unit").asText());
            assertEquals("元/模组", oldRange.path("series").get(0).path("currentQuote").path("unit").asText());
        } finally {
            mvc.perform(delete("/api/admin/market/catalog/" + cid + "?version=2").with(user("owner")).with(csrf())).andExpect(status().isOk());
        }
    }
}
