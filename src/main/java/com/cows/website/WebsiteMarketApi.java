package com.cows.website;

import com.cows.commons.api.BaseResponse;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@Validated
@RequestMapping("/api/admin")
public class WebsiteMarketApi {
    private final WebsiteMarket market;

    public WebsiteMarketApi(WebsiteMarket market) {
        this.market = market;
    }

    @GetMapping("/market")
    Object list() {
        return BaseResponse.success(market.list(true));
    }

    @PostMapping("/market")
    @ResponseStatus(HttpStatus.CREATED)
    Object create(@Valid @RequestBody WebsiteMarket.Input input) {
        return BaseResponse.success(market.save(null, input));
    }

    @PutMapping("/market/{id}")
    Object update(@PathVariable String id, @Valid @RequestBody WebsiteMarket.Input input) {
        return BaseResponse.success(market.save(id, input));
    }

    @DeleteMapping("/market/{id}")
    Object delete(@PathVariable String id, @RequestParam long version) {
        market.delete(id, version);
        return BaseResponse.success();
    }

    @PutMapping("/market-settings")
    Object settings(@Valid @RequestBody WebsiteMarket.SettingsInput input) {
        return BaseResponse.success(market.saveSettings(input));
    }

    @GetMapping("/market/catalog")
    Object catalog() {
        return BaseResponse.success(market.catalog(true));
    }

    @PostMapping("/market/catalog")
    @ResponseStatus(HttpStatus.CREATED)
    Object createCatalog(@Valid @RequestBody WebsiteMarket.CatalogInput input) {
        return BaseResponse.success(market.saveCatalog(null, input));
    }

    @PutMapping("/market/catalog/{id}")
    Object updateCatalog(@PathVariable String id, @Valid @RequestBody WebsiteMarket.CatalogInput input) {
        return BaseResponse.success(market.saveCatalog(id, input));
    }

    @DeleteMapping("/market/catalog/{id}")
    Object deleteCatalog(@PathVariable String id, @RequestParam long version) {
        market.deleteCatalog(id, version);
        return BaseResponse.success();
    }

    @GetMapping("/market/{id}/price-history")
    Object priceHistory(@PathVariable String id) {
        return BaseResponse.success(market.adminPriceHistory(id));
    }

    @PostMapping("/market/{id}/price-history")
    @ResponseStatus(HttpStatus.CREATED)
    Object addPriceHistory(@PathVariable String id, @Valid @RequestBody List<WebsiteMarket.PricePointInput> points) {
        return BaseResponse.success(market.addPriceHistory(id, points));
    }

    @PutMapping("/market/{id}/price-history")
    Object updatePriceHistory(@PathVariable String id, @Valid @RequestBody WebsiteMarket.PricePointInput point) {
        return BaseResponse.success(market.updatePriceHistory(id, point));
    }
}
