"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
} from "react";

import { isAxiosError } from "axios";
import { getCurrentUser } from "@/services/auth.service";

type User = {
  id: number;
  fullName: string;
  username: string;
  role: string;
  branch: string;
};

type AuthContextType = {
  user: User | null;
  loading: boolean;
};

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
});

export function AuthProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadUser() {
      let token: string | null = null;

      try {
        token = localStorage.getItem("token");
        if (!token) return;

        const data = await getCurrentUser();

        setUser(data.user);
      } catch (error) {
        if (isAxiosError(error) && error.response?.status === 401) {
          if (localStorage.getItem("token") === token) {
            localStorage.removeItem("token");
            setUser(null);
          }
        } else {
          console.error(error);
        }
      } finally {
        setLoading(false);
      }
    }

    loadUser();
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}