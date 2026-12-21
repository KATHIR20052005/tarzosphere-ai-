package com.tarzoshub.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.tarzoshub.entity.Product;
import com.tarzoshub.entity.Review;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestTemplate;

import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@Service
public class GeminiAiService {
    private final String apiKey;
    private final String model;
    private final String apiBaseUrl;
    private final RestTemplate restTemplate = new RestTemplate();
    private final ObjectMapper objectMapper = new ObjectMapper();

    public GeminiAiService(
        @Value("${app.gemini.api-key:}") String apiKey,
        @Value("${app.gemini.model:gemini-2.5-flash}") String model,
        @Value("${app.gemini.api-base-url:https://generativelanguage.googleapis.com/v1beta}") String apiBaseUrl
    ) {
        this.apiKey = apiKey;
        this.model = model;
        this.apiBaseUrl = apiBaseUrl;
    }

    private void requireApiKey() {
        if (apiKey == null || apiKey.isBlank()) {
            throw new IllegalStateException("GEMINI_API_KEY is not configured in backend environment variables.");
        }
    }

    public JsonNode generateStructuredJson(String systemInstruction, String userPrompt) {
        requireApiKey();
        String endpoint = apiBaseUrl + "/models/" + model + ":generateContent";

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.set("x-goog-api-key", apiKey);

        Map<String, Object> body = Map.of(
            "system_instruction", Map.of("parts", List.of(Map.of("text", systemInstruction))),
            "contents", List.of(Map.of("role", "user", "parts", List.of(Map.of("text", userPrompt)))),
            "generationConfig", Map.of(
                "temperature", 0.3,
                "responseMimeType", "application/json"
            )
        );

        try {
            String raw = restTemplate.postForObject(endpoint, new HttpEntity<>(body, headers), String.class);
            JsonNode root = objectMapper.readTree(raw);
            String jsonText = root.path("candidates").path(0).path("content").path("parts").path(0).path("text").asText("{}");
            return objectMapper.readTree(jsonText);
        } catch (Exception ex) {
            throw new RuntimeException("Gemini API request failed: " + ex.getMessage(), ex);
        }
    }

    public JsonNode chatWithCatalog(String message, List<Product> catalog) {
        String catalogSummary = catalog.stream()
            .limit(40)
            .map(p -> String.format("ID=%d | %s | Category=%s | Price=$%s | Stock=%d",
                p.getId(), p.getTitle(), p.getCategory().getName(), p.getPrice(), p.getStockCount()))
            .collect(Collectors.joining("\n"));

        String system = """
            You are the Tarzo's Hub AI shopping assistant.
            Recommend ONLY products present in the provided MySQL catalog below. Never invent products or prices.
            Respond strictly as JSON: {"reply":"...","recommendedProductIds":[1,2],"followUps":["..."]}.
            """;
        return generateStructuredJson(system, "CATALOG:\n" + catalogSummary + "\n\nUSER QUESTION:\n" + message);
    }

    public JsonNode smartSearch(String query, List<Product> catalog) {
        String catalogSummary = catalog.stream()
            .limit(40)
            .map(p -> String.format("ID=%d | %s | Category=%s | Price=$%s",
                p.getId(), p.getTitle(), p.getCategory().getName(), p.getPrice()))
            .collect(Collectors.joining("\n"));

        String system = """
            Interpret the shopper's natural-language query against the provided catalog.
            Never invent products or prices.
            Respond strictly as JSON: {"matchedProductIds":[1,2],"summary":"...","maxBudgetInr":null}.
            """;
        return generateStructuredJson(system, "CATALOG:\n" + catalogSummary + "\n\nSEARCH QUERY:\n" + query);
    }

    public JsonNode analyzeReviews(String productTitle, List<Review> reviews) {
        String reviewLines = reviews.stream()
            .limit(50)
            .map(r -> String.format("Rating=%d/5 | %s", r.getRating(), r.getComment()))
            .collect(Collectors.joining("\n"));

        String system = """
            Analyze ONLY the provided real customer reviews. Do not invent complaints or praise.
            Respond strictly as JSON: {"summary":"...","sentiment":{"positive":0,"neutral":0,"negative":0},"pros":["..."],"cons":["..."]}.
            """;
        return generateStructuredJson(system, "PRODUCT: " + productTitle + "\n\nREVIEWS:\n" + reviewLines);
    }

    public JsonNode generateProductDescription(String productName, String category, String specifications) {
        String system = """
            Write accurate e-commerce copy based strictly on the provided specifications.
            Respond strictly as JSON: {"seoTitle":"...","description":"...","highlights":["..."],"tags":["..."]}.
            """;
        String prompt = "Name: " + productName + "\nCategory: " + category + "\nSpecifications: " + specifications;
        return generateStructuredJson(system, prompt);
    }
}
