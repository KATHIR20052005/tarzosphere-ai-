package com.tarzoshub.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.tarzoshub.entity.Product;
import com.tarzoshub.entity.Review;
import com.tarzoshub.repository.ProductRepository;
import com.tarzoshub.repository.ReviewRepository;
import com.tarzoshub.service.GeminiAiService;
import com.tarzoshub.service.RecommendationService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.Set;

@RestController
@RequestMapping("/api")
public class AiController {
    private final GeminiAiService geminiAiService;
    private final RecommendationService recommendationService;
    private final ProductRepository productRepository;
    private final ReviewRepository reviewRepository;

    public AiController(
        GeminiAiService geminiAiService,
        RecommendationService recommendationService,
        ProductRepository productRepository,
        ReviewRepository reviewRepository
    ) {
        this.geminiAiService = geminiAiService;
        this.recommendationService = recommendationService;
        this.productRepository = productRepository;
        this.reviewRepository = reviewRepository;
    }

    public record ChatRequest(@NotBlank @Size(max = 500) String message) {}
    public record SearchRequest(@NotBlank @Size(max = 300) String query) {}
    public record GenerateDescRequest(
        @NotBlank @Size(min = 2, max = 200) String productName,
        @NotBlank @Size(max = 80) String category,
        @NotBlank @Size(min = 5, max = 1200) String specifications
    ) {}
    public record RecommendationRequest(
        Long currentProductId,
        Set<Long> browsingHistoryIds,
        Set<Long> wishlistIds,
        Set<Long> purchasedIds
    ) {}

    @PostMapping("/ai/chat")
    public ResponseEntity<?> chat(@Valid @RequestBody ChatRequest req) {
        try {
            List<Product> catalog = productRepository.findByActiveTrue();
            JsonNode result = geminiAiService.chatWithCatalog(req.message(), catalog);
            return ResponseEntity.ok(result);
        } catch (IllegalStateException ex) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(Map.of("error", ex.getMessage()));
        } catch (Exception ex) {
            return ResponseEntity.status(HttpStatus.BAD_GATEWAY).body(Map.of("error", ex.getMessage()));
        }
    }

    @PostMapping("/ai/search")
    public ResponseEntity<?> smartSearch(@Valid @RequestBody SearchRequest req) {
        try {
            List<Product> catalog = productRepository.findByActiveTrue();
            JsonNode result = geminiAiService.smartSearch(req.query(), catalog);
            return ResponseEntity.ok(result);
        } catch (IllegalStateException ex) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(Map.of("error", ex.getMessage()));
        } catch (Exception ex) {
            return ResponseEntity.status(HttpStatus.BAD_GATEWAY).body(Map.of("error", ex.getMessage()));
        }
    }

    @PostMapping("/ai/reviews/analyze")
    public ResponseEntity<?> analyzeReviews(@RequestParam Long productId) {
        Product product = productRepository.findById(productId).orElse(null);
        if (product == null) return ResponseEntity.notFound().build();
        List<Review> reviews = reviewRepository.findByProduct_IdOrderByCreatedAtDesc(productId);
        if (reviews.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("error", "No reviews available yet for this product."));
        }
        try {
            JsonNode result = geminiAiService.analyzeReviews(product.getTitle(), reviews);
            return ResponseEntity.ok(result);
        } catch (IllegalStateException ex) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(Map.of("error", ex.getMessage()));
        } catch (Exception ex) {
            return ResponseEntity.status(HttpStatus.BAD_GATEWAY).body(Map.of("error", ex.getMessage()));
        }
    }

    @PostMapping("/recommendations")
    public Map<String, List<Product>> recommendations(@RequestBody RecommendationRequest req) {
        List<Product> catalog = productRepository.findByActiveTrue();
        return recommendationService.computeRecommendations(
            catalog,
            req.currentProductId(),
            req.browsingHistoryIds() == null ? Set.of() : req.browsingHistoryIds(),
            req.wishlistIds() == null ? Set.of() : req.wishlistIds(),
            req.purchasedIds() == null ? Set.of() : req.purchasedIds()
        );
    }

    @PostMapping("/ai/generate-description")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<?> generateDescription(@Valid @RequestBody GenerateDescRequest req) {
        try {
            JsonNode result = geminiAiService.generateProductDescription(
                req.productName(), req.category(), req.specifications()
            );
            return ResponseEntity.ok(result);
        } catch (IllegalStateException ex) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(Map.of("error", ex.getMessage()));
        } catch (Exception ex) {
            return ResponseEntity.status(HttpStatus.BAD_GATEWAY).body(Map.of("error", ex.getMessage()));
        }
    }
}
