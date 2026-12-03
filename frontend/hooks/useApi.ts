import { useContext } from 'react';
import { ClientContext } from '@/lib/api/context';

export const useApi = () => useContext(ClientContext);
