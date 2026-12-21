package com.tarzoshub.service;

import com.tarzoshub.entity.Product;
import org.springframework.stereotype.Service;

import java.util.*;

@Service
public class RecommendationService {

    public Map<String, List<Product>> computeRecommendations(
        List<Product> catalog,
        Long currentProductId,
        Set<Long> browsingHistoryIds,
        Set<Long> wishlistIds,
        Set<Long> purchasedIds
    ) {
        Map<String, Double> categoryAffinity = new HashMap<>();
        Set<Long> interacted = new HashSet<>();
        interacted.addAll(browsingHistoryIds);
        interacted.addAll(wishlistIds);
        interacted.addAll(purchasedIds);

        Map<Long, Product> byId = new HashMap<>();
        for (Product p : catalog) {
            byId.put(p.getId(), p);
        }

        for (Long id : browsingHistoryIds) {
            Product p = byId.get(id);
            if (p != null) categoryAffinity.merge(p.getCategory().getSlug(), 1.5, Double::sum);
        }
        for (Long id : wishlistIds) {
            Product p = byId.get(id);
            if (p != null) categoryAffinity.merge(p.getCategory().getSlug(), 2.5, Double::sum);
        }
        for (Long id : purchasedIds) {
            Product p = byId.get(id);
            if (p != null) categoryAffinity.merge(p.getCategory().getSlug(), 3.0, Double::sum);
        }

        List<Product> personalized = catalog.stream()
            .filter(p -> !Objects.equals(p.getId(), currentProductId))
            .sorted((a, b) -> Double.compare(
                score(b, categoryAffinity, interacted),
                score(a, categoryAffinity, interacted)
            ))
            .limit(4)
            .toList();

        Product current = currentProductId == null ? null : byId.get(currentProductId);
        List<Product> similar = current == null ? List.of() : catalog.stream()
            .filter(p -> !Objects.equals(p.getId(), currentProductId))
            .filter(p -> p.getCategory().getSlug().equalsIgnoreCase(current.getCategory().getSlug()))
            .sorted((a, b) -> b.getRatingAvg().compareTo(a.getRatingAvg()))
            .limit(4)
            .toList();

        List<Product> frequentlyBoughtTogether = current == null ? List.of() : catalog.stream()
            .filter(p -> !Objects.equals(p.getId(), currentProductId))
            .filter(p -> !p.getCategory().getSlug().equalsIgnoreCase(current.getCategory().getSlug()))
            .sorted((a, b) -> b.getRatingAvg().compareTo(a.getRatingAvg()))
            .limit(4)
            .toList();

        return Map.of(
            "personalized", personalized,
            "similar", similar,
            "frequentlyBoughtTogether", frequentlyBoughtTogether
        );
    }

    private double score(Product p, Map<String, Double> affinity, Set<Long> interacted) {
        double catScore = affinity.getOrDefault(p.getCategory().getSlug(), 0.5);
        double ratingScore = p.getRatingAvg().doubleValue() * 0.6;
        double noveltyBonus = interacted.contains(p.getId()) ? -0.4 : 0.8;
        return catScore + ratingScore + noveltyBonus;
    }
}
