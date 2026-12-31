import { createContext, useContext } from "react";

// Menus are rendered at the end of the page, outside the window they were
// opened from, so they cannot inherit its text size. A window with a scale of
// its own names a class here, and every menu opened inside it wears that class.
export const MenuScaleContext = createContext("");

export const useMenuClassName = base => {
  const scale = useContext(MenuScaleContext);
  return scale ? `${base} ${scale}` : base;
};
