// Shared state for the Playground panel docked beside lessons (its own file so lesson widgets can use it without
// importing the whole Playground).
import { createContext, useContext } from 'react'

export const SidePlaygroundContext = createContext(null)
export const useSidePlayground = () => useContext(SidePlaygroundContext)
