import {createContext,useContext} from 'react';
export const HomeExecutionContext=createContext(null);
export function useHomeExecution(){return useContext(HomeExecutionContext);}
