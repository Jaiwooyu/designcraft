import { createContext } from 'react';
import { ApiClient } from './client';

export const ClientContext = createContext(new ApiClient());
