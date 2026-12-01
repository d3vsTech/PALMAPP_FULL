/**
 * Etapa 1 del wizard de planilla — Información General.
 * Extraída de NuevaPlanillaWizard.tsx tal cual; el estado vive en el padre
 * y llega por props. JSX sin cambios.
 */
import { Card, CardContent, CardHeader, CardTitle } from '../../../components/ui/card';
import { Input } from '../../../components/ui/input';
import { Label } from '../../../components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../../components/ui/select';
import { FileText } from 'lucide-react';

export interface PredioOpcion {
  id: string;
  nombre: string;
}

interface Props {
  fecha: string;
  setFecha: (v: string) => void;
  /** Predios activos de la finca (`parametricas.predios`). */
  predios: PredioOpcion[];
  predioId: string;
  setPredioId: (v: string) => void;
  /**
   * `true` en una planilla que ya existe: el predio no se cambia desde acá
   * una vez hay jornales o cosechas registrados en lotes de ese predio.
   */
  predioBloqueado?: boolean;
  /** Libera el selector bloqueado. Sin esto, el predio queda de solo lectura. */
  onCambiarPredio?: () => void;
  /** `true` después de pulsar "Cambiar": muestra el aviso de los lotes. */
  predioDesbloqueado?: boolean;
  elaboradoPor: string;
  setElaboradoPor: (v: string) => void;
  huboLluvia: 'si' | 'no' | '';
  setHuboLluvia: (v: 'si' | 'no') => void;
  lluvia: string;
  setLluvia: (v: string) => void;
  inicioLabores: string;
  setInicioLabores: (v: string) => void;
}

/**
 * Predio de la planilla (§2.1, 2026-12-01). Es obligatorio: la planilla dejó
 * de ser "el día de la finca" y pasó a ser "un día en un predio". Con un solo
 * predio el padre lo deja preseleccionado, pero el campo se muestra igual
 * para que quien llena sepa a qué finca está cargando.
 */
function PredioSelect({
  predios,
  predioId,
  setPredioId,
  bloqueado,
  onCambiar,
  recienDesbloqueado = false,
}: {
  predios: PredioOpcion[];
  predioId: string;
  setPredioId: (v: string) => void;
  bloqueado: boolean;
  onCambiar?: () => void;
  recienDesbloqueado?: boolean;
}) {
  const sinPredios = predios.length === 0;
  // Una histórica sin predio: el selector queda vacío y se puede asignar.
  const nombreActual = predios.find((p) => p.id === predioId)?.nombre ?? '';

  if (bloqueado) {
    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor="predio">Predio</Label>
          {/* Asignarle el predio a una histórica, o corregirlo, es un cambio
              explícito: con labores de palma dentro el backend rechaza el que
              no corresponda a sus lotes (§2.2). */}
          {onCambiar && (
            <button
              type="button"
              onClick={onCambiar}
              className="text-xs font-medium text-primary hover:underline"
            >
              Cambiar
            </button>
          )}
        </div>
        <Input
          id="predio"
          value={nombreActual || 'Sin predio'}
          readOnly
          className="bg-muted/30 cursor-not-allowed"
        />
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <Label htmlFor="predio">Predio <span className="text-destructive">*</span></Label>
      <Select value={predioId} onValueChange={setPredioId} disabled={sinPredios}>
        <SelectTrigger id="predio">
          <SelectValue placeholder={sinPredios ? 'La finca no tiene predios activos' : 'Seleccionar predio'} />
        </SelectTrigger>
        <SelectContent>
          {predios.map((p) => (
            <SelectItem key={p.id} value={p.id}>{p.nombre}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      {sinPredios && (
        <p className="text-xs text-destructive">
          Crea un predio en Plantación antes de registrar la planilla.
        </p>
      )}
      {recienDesbloqueado && !sinPredios && (
        <p className="text-xs text-muted-foreground">
          Las labores de palma ya registradas deben ser de este predio. Si no,
          el guardado se rechaza y dice qué lotes estorban.
        </p>
      )}
    </div>
  );
}

export function EtapaInfoGeneral({
  fecha,
  setFecha,
  predios,
  predioId,
  setPredioId,
  predioBloqueado = false,
  onCambiarPredio,
  predioDesbloqueado = false,
  elaboradoPor,
  setElaboradoPor,
  huboLluvia,
  setHuboLluvia,
  lluvia,
  setLluvia,
  inicioLabores,
  setInicioLabores,
}: Props) {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft">
            <FileText className="h-4 w-4 text-primary" strokeWidth={2} />
          </div>
          <div>
            <CardTitle>Información general</CardTitle>
            <p className="text-sm text-muted-foreground">
              Ingresa los datos básicos de la planilla
            </p>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="grid gap-6 md:grid-cols-2">
          <PredioSelect
            predios={predios}
            predioId={predioId}
            setPredioId={setPredioId}
            bloqueado={predioBloqueado}
            onCambiar={onCambiarPredio}
            recienDesbloqueado={predioDesbloqueado}
          />

          <div className="space-y-2">
            <Label htmlFor="fecha">Fecha <span className="text-destructive">*</span></Label>
            <Input
              id="fecha"
              type="date"
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="elaboradoPor">Elaborado por <span className="text-destructive">*</span></Label>
            <Input
              id="elaboradoPor"
              placeholder="Nombre completo"
              value={elaboradoPor}
              onChange={(e) => setElaboradoPor(e.target.value)}
              readOnly
              className="bg-muted/30 cursor-not-allowed"
            />
          </div>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="huboLluvia">¿Hubo lluvia?</Label>
            <Select
              value={huboLluvia}
              onValueChange={(value) => {
                setHuboLluvia(value as 'si' | 'no');
                if (value === 'no') {
                  setLluvia('');
                }
              }}
            >
              <SelectTrigger id="huboLluvia">
                <SelectValue placeholder="Seleccionar" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="si">Sí</SelectItem>
                <SelectItem value="no">No</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {huboLluvia === 'si' && (
            <div className="space-y-2">
              <Label htmlFor="lluvia">Lluvia (mm)</Label>
              <Input
                id="lluvia"
                type="number" step="0.001"
                placeholder="Ej: 15"
                value={lluvia}
                onChange={(e) => setLluvia(e.target.value)}
              />
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="inicioLabores">Inicio de labores</Label>
            <Input
              id="inicioLabores"
              type="time"
              value={inicioLabores}
              onChange={(e) => setInicioLabores(e.target.value)}
            />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
