package com.tarzoshub.repository;

import com.tarzoshub.entity.Product;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.math.BigDecimal;
import java.util.List;

public interface ProductRepository extends JpaRepository<Product, Long> {
    List<Product> findByActiveTrue();
    List<Product> findByActiveTrueAndCategory_SlugIgnoreCase(String slug);

    @Query("""
        SELECT p FROM Product p
        WHERE p.active = true
          AND (:categorySlug IS NULL OR LOWER(p.category.slug) = LOWER(:categorySlug))
          AND (:maxPrice IS NULL OR p.price <= :maxPrice)
          AND (:query IS NULL OR LOWER(p.title) LIKE LOWER(CONCAT('%', :query, '%'))
               OR LOWER(p.description) LIKE LOWER(CONCAT('%', :query, '%')))
        """)
    List<Product> searchProducts(
        @Param("query") String query,
        @Param("categorySlug") String categorySlug,
        @Param("maxPrice") BigDecimal maxPrice
    );
}
