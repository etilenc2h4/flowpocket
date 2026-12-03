"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { authService, AuthUser, ProfileUpdatePayload } from "./auth-service";

export type User = AuthUser;

interface AuthContextType {
  user: User | null;
  loading: boolean;
  refreshUser: () => Promise<void>;
  updateProfile: (
    data: ProfileUpdatePayload
  ) => Promise<{ success: boolean; error?: string; user?: User }>;
  login: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  register: (
    email: string,
    password: string,
    display_name: string
  ) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
  revokeAllSessions: () => Promise<{ success: boolean; message?: string }>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = async () => {
    try {
      const res = await authService.getMe();
      if (res.data) {
        setUser(res.data);
      } else {
        setUser(null);
      }
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshUser();
  }, []);

  const updateProfile = async (data: ProfileUpdatePayload) => {
    const res = await authService.updateProfile(data);
    if (res.data) {
      setUser(res.data);
      return { success: true, user: res.data };
    }
    return { success: false, error: res.error || "Không thể cập nhật hồ sơ" };
  };

  const login = async (email: string, password: string) => {
    const res = await authService.login(email, password);

    if (res.data?.user) {
      setUser(res.data.user);
      return { success: true };
    }
    return { success: false, error: res.error || "Đăng nhập thất bại" };
  };

  const register = async (email: string, password: string, display_name: string) => {
    const res = await authService.register(email, password, display_name);

    if (res.data?.user) {
      setUser(res.data.user);
      return { success: true };
    }
    return { success: false, error: res.error || "Đăng ký thất bại" };
  };

  const logout = async () => {
    try {
      await authService.logout();
    } finally {
      setUser(null);
      if (typeof window !== "undefined") {
        sessionStorage.clear();
      }
    }
  };

  const revokeAllSessions = async () => {
    const res = await authService.revokeAllSessions();
    if (res.data) {
      setUser(null);
      return { success: true, message: res.data.message };
    }
    return { success: false, message: res.error || "Thu hồi phiên thất bại" };
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        refreshUser,
        updateProfile,
        login,
        register,
        logout,
        revokeAllSessions,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
