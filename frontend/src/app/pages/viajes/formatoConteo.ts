/**
 * Planilla de campo en blanco — descarga e impresión.
 *
 * La hoja no depende del viaje, de la finca ni del día: es el mismo PDF
 * siempre. Por eso no se pide al abrir una pantalla, solo al pulsar el botón,
 * y por eso los dos botones (listado de Viajes y paso "Conteo cosecha")
 * comparten este archivo en vez de repetir la descarga en cada pantalla.
 *
 * Contrato: ENTREGA_FRONT_FORMATO_CONTEO.md
 */
import { toast } from 'sonner';
import { viajesApi } from '../../../api/viajes';
import { imprimirPdf } from '../../lib/pdf/imprimirPdf';

const NOMBRE_ARCHIVO = 'planilla_campo_registro_viaje.pdf';

/** Baja el PDF al disco. Devuelve `false` si el backend falló. */
export async function descargarFormatoConteo(): Promise<boolean> {
  try {
    const blob = await viajesApi.formatoConteoPdf();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = NOMBRE_ARCHIVO;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    return true;
  } catch (e) {
    toast.error(mensaje(e, 'No se pudo descargar la planilla de campo'));
    return false;
  }
}

/** Abre el diálogo de impresión con el mismo PDF, sin pasar por el disco. */
export async function imprimirFormatoConteo(): Promise<boolean> {
  try {
    imprimirPdf(await viajesApi.formatoConteoPdf(true));
    return true;
  } catch (e) {
    toast.error(mensaje(e, 'No se pudo abrir la planilla de campo'));
    return false;
  }
}

function mensaje(e: unknown, porDefecto: string): string {
  const err = (e ?? {}) as { message?: string };
  return err.message || porDefecto;
}
