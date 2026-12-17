import { useQuery } from '@tanstack/react-query';
import { api } from './api';

export type Profile = {
  id: string; email: string; emailVerified: boolean; name: string;
  targetRole: string | null; interviewDate: string | null; timezone: string;
};

export const useProfile = () => useQuery({ queryKey: ['profile'], queryFn: () => api<Profile>('/users/me') });
