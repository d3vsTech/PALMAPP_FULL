import type { Hoja } from './tipos';

/**
 * Arma el .xlsx con exceljs. La librería se carga solo al descargar, así que
 * no entra al bundle inicial.
 *
 * Mismo formato que las plantillas de carga del backend: títulos en la fila 1,
 * verde oscuro con letra blanca en negrilla, fijos al bajar.
 */

const VERDE_PLANTILLA = 'FF1A472A';

const FORMATOS = {
  pesos: '"$"#,##0',
  numero: '#,##0.##',
  fecha: 'dd/mm/yyyy',
} as const;

/** Excel solo acepta 31 caracteres y nombres únicos por libro. */
function nombreDeHoja(nombre: string, usados: Set<string>): string {
  const base = nombre.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31);
  let final = base;
  for (let i = 2; usados.has(final.toLowerCase()); i++) final = `${base.slice(0, 28)} ${i}`;
  usados.add(final.toLowerCase());
  return final;
}

type Libro = import('exceljs').Workbook;
type HojaExcel = import('exceljs').Worksheet;

/** Fila de títulos igual a la de las plantillas. */
function filaDeTitulos(ws: HojaExcel, titulos: string[]) {
  const fila = ws.addRow(titulos);
  fila.eachCell((c) => {
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: VERDE_PLANTILLA } };
    c.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    c.alignment = { vertical: 'middle', horizontal: 'left', wrapText: false };
  });
  fila.height = 20;
  ws.views = [{ state: 'frozen', ySplit: 1 }];
}

function filaDeDatos(ws: HojaExcel, valores: (string | number | Date)[]) {
  const fila = ws.addRow(valores);
  fila.eachCell((c) => {
    c.font = { size: 11 };
    c.alignment = { vertical: 'middle', horizontal: 'left' };
  });
  fila.height = 18;
  return fila;
}

export interface Encabezado {
  titulo: string;
  finca: string;
  /** Texto del filtro usado, por ejemplo "Estado: Activos". */
  filtro?: string;
}

/**
 * La finca, la fecha y los filtros van en una hoja aparte, para que cada hoja
 * de datos empiece en la fila 1 y se pueda ordenar y filtrar sin estorbos.
 */
function hojaDeInformacion(
  libro: Libro,
  hojas: { hoja: Hoja; encabezado: Encabezado }[],
  nombres: string[],
) {
  const ws = libro.addWorksheet('Información');
  filaDeTitulos(ws, ['Dato', 'Valor']);
  ws.getColumn(1).width = 26;
  ws.getColumn(2).width = 48;
  filaDeDatos(ws, ['Finca', hojas[0]?.encabezado.finca ?? '']);
  filaDeDatos(ws, [
    'Descargado el',
    new Date().toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' }),
  ]);
  hojas.forEach(({ hoja, encabezado }, i) => {
    filaDeDatos(ws, [
      `Hoja "${nombres[i]}"`,
      `${hoja.filas.length} registros${encabezado.filtro ? ` · ${encabezado.filtro}` : ''}`,
    ]);
  });
}

export async function descargarExcel(
  hojas: { hoja: Hoja; encabezado: Encabezado }[],
  archivo: string,
) {
  const { default: ExcelJS } = await import('exceljs');
  const libro = new ExcelJS.Workbook();
  libro.creator = 'PalmApp';
  libro.created = new Date();
  const usados = new Set<string>(['información']);
  const nombres: string[] = [];

  for (const { hoja } of hojas) {
    const nombre = nombreDeHoja(hoja.nombre, usados);
    nombres.push(nombre);
    const ws = libro.addWorksheet(nombre);

    filaDeTitulos(ws, hoja.columnas.map((c) => c.titulo));
    if (hoja.filas.length === 0) {
      filaDeDatos(ws, ['No hay registros con este filtro.']).getCell(1).font = {
        italic: true,
        size: 11,
      };
    }
    for (const fila of hoja.filas) {
      // Excel guarda las fechas sin zona horaria: se pasa el día tal cual, a
      // medianoche en hora universal, o el archivo muestra el día anterior.
      filaDeDatos(
        ws,
        fila.map((v) =>
          v === null
            ? ''
            : v instanceof Date
              ? new Date(Date.UTC(v.getFullYear(), v.getMonth(), v.getDate()))
              : v,
        ),
      );
    }

    // Mismo criterio de ancho que las plantillas: mínimo 15 y el título con
    // margen, para que no salga "####" ni haya que ajustar a mano.
    hoja.columnas.forEach((col, i) => {
      const columna = ws.getColumn(i + 1);
      columna.width = Math.max(15, col.titulo.length + 6, col.ancho ?? 0);
      if (col.tipo && col.tipo !== 'texto') columna.numFmt = FORMATOS[col.tipo];
    });
  }

  hojaDeInformacion(libro, hojas, nombres);

  const buffer = await libro.xlsx.writeBuffer();
  guardarArchivo(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    archivo,
  );
}

/**
 * Dispara la descarga de un blob con el nombre dado.
 *
 * Vive aquí porque lo usan las dos vías: el Excel que se arma en el navegador
 * y el que llega hecho desde el backend (`GET reportes/...`).
 */
export function guardarArchivo(blob: Blob, archivo: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = archivo;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
