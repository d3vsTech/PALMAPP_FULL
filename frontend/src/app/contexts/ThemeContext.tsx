/**
 * Tema claro u oscuro de la app.
 *
 * Los dos juegos de tokens viven en `theme.css`: la clase `dark` en el `html`
 * es la que cambia de uno al otro. La app abre siempre en el tema claro; el
 * oscuro solo queda si el usuario lo elige con el botón, y esa elección se
 * recuerda por navegador.
 */
import { createContext, useContext, useEffect, useMemo, useState, ReactNode } from 'react';

type Theme = 'dark' | 'light';

interface ThemeContextType {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
}

/**
 * Clave nueva: la anterior ('theme') se guardaba sola con el tema del sistema
 * en la primera visita, y quien tenía el celular en oscuro quedaba en oscuro
 * sin haberlo pedido. Aquí solo se guarda lo que el usuario elige.
 */
const CLAVE = 'tema-elegido';

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

/** Lo que eligió el usuario; si nunca eligió, el tema claro. */
function temaInicial(): Theme {
  try {
    const guardado = localStorage.getItem(CLAVE);
    if (guardado === 'dark' || guardado === 'light') return guardado;
  } catch {
    /* sin almacenamiento: tema claro */
  }
  return 'light';
}

function recordar(theme: Theme) {
  try {
    localStorage.setItem(CLAVE, theme);
  } catch {
    /* sin almacenamiento: el tema dura lo que dure la pestaña */
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(temaInicial);

  useEffect(() => {
    const raiz = window.document.documentElement;
    raiz.classList.remove('light', 'dark');
    raiz.classList.add(theme);
    // La barra de estado del celular se pinta del color del marco.
    raiz.style.colorScheme = theme;
  }, [theme]);

  const valor = useMemo<ThemeContextType>(
    () => ({
      theme,
      setTheme: (t: Theme) => {
        recordar(t);
        setTheme(t);
      },
      toggleTheme: () =>
        setTheme((previo) => {
          const siguiente: Theme = previo === 'dark' ? 'light' : 'dark';
          recordar(siguiente);
          return siguiente;
        }),
    }),
    [theme],
  );

  return <ThemeContext.Provider value={valor}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (context === undefined) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}
