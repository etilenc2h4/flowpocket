"use client";

import { useState, useCallback, useEffect } from "react";
import { debtService } from "../debt-service";
import { personalFinanceService } from "@/features/personal-finance/personal-finance-service";
import { PeerDebtSummaryResponse } from "../types";
import { Wallet } from "@/features/personal-finance/types";

export type DebtTabFilter = "ALL" | "RECEIVABLE" | "PAYABLE" | "PENDING_APPROVAL" | "SETTLED";

export function useDebts() {
  const [summary, setSummary] = useState<PeerDebtSummaryResponse | null>(null);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeFilter, setActiveFilter] = useState<DebtTabFilter>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params: {
        perspective?: "RECEIVABLE" | "PAYABLE";
        status?: string;
        search?: string;
      } = {};

      if (activeFilter === "RECEIVABLE" || activeFilter === "PAYABLE") {
        params.perspective = activeFilter;
        params.status = "OPEN";
      } else if (activeFilter === "PENDING_APPROVAL") {
        params.status = "PENDING_APPROVAL";
      } else if (activeFilter === "SETTLED") {
        params.status = "SETTLED";
      }

      if (searchQuery.trim()) {
        params.search = searchQuery.trim();
      }

      const [debtRes, walletRes] = await Promise.all([
        debtService.list(params),
        personalFinanceService.getWallets(),
      ]);

      if (debtRes.data) {
        setSummary(debtRes.data);
      } else if (debtRes.error) {
        setError(debtRes.error);
      }

      if (walletRes.data) {
        setWallets(walletRes.data);
      }
    } catch (err: any) {
      setError(err?.message || "Không thể tải Sổ ghi nợ");
    } finally {
      setLoading(false);
    }
  }, [activeFilter, searchQuery]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  return {
    summary,
    wallets,
    loading,
    error,
    activeFilter,
    setActiveFilter,
    searchQuery,
    setSearchQuery,
    fetchData,
  };
}
