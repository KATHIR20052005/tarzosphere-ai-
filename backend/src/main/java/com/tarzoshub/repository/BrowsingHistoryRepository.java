package com.tarzoshub.repository;

import com.tarzoshub.entity.BrowsingHistory;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;

public interface BrowsingHistoryRepository extends JpaRepository<BrowsingHistory, Long> {
    List<BrowsingHistory> findTop20ByUser_IdOrderByLastViewedAtDesc(Long userId);
    Optional<BrowsingHistory> findByUser_IdAndProduct_Id(Long userId, Long productId);
}
