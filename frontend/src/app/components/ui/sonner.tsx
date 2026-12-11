"use client";

import { useTheme } from "next-themes";
import { Toaster as Sonner, ToasterProps } from "sonner";

/**
 * Los toasts van arriba a la derecha, no abajo.
 *
 * Abajo a la derecha es donde viven los botones de acción primaria de casi
 * todas las pantallas (Guardar, Confirmar, Siguiente). El toast se monta
 * encima y se come el clic hasta que se va solo, así que tocaba esperarlo.
 *
 * El `offset` lo baja para que no choque con el Topbar, que es `sticky` y mide
 * h-16 en desktop y h-14 en móvil.
 */
const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme();

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      position="top-right"
      offset={{ top: "5rem", right: "1.5rem" }}
      mobileOffset={{ top: "4.25rem", right: "1rem", left: "1rem" }}
      closeButton
      /* Tres a la vez y cinco segundos: apilados tapaban la pantalla y el
         texto se iba antes de que alcanzara a leerse. */
      visibleToasts={3}
      duration={5000}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
        } as React.CSSProperties
      }
      {...props}
    />
  );
};

export { Toaster };
