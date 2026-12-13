import { Camera, Compass, LocateFixed, RotateCcw } from 'lucide-react';
import type { CameraPreset } from '../types/controller';

interface Vehicle3DControlsProps {
  activePreset: CameraPreset;
  headingDeg: number;
  onSelectPreset: (preset: CameraPreset) => void;
  onResetCamera: () => void;
  onResetPose: () => void;
}

const PRESETS: Array<{ id: CameraPreset; label: string }> = [
  { id: 'threeQuarter', label: '3/4' },
  { id: 'front', label: 'Front' },
  { id: 'rear', label: 'Rear' },
  { id: 'left', label: 'Left' },
  { id: 'right', label: 'Right' },
  { id: 'top', label: 'Top' },
];

export function Vehicle3DControls({
  activePreset,
  headingDeg,
  onSelectPreset,
  onResetCamera,
  onResetPose,
}: Vehicle3DControlsProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-cyan-500/15 bg-slate-950/75 px-3 py-2.5 sm:px-4">
      {/* Camera Angle Presets */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 inline-flex items-center gap-1 font-mono text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
          <Camera className="h-3.5 w-3.5 text-cyan-400" />
          Cam:
        </span>
        {PRESETS.map((preset) => {
          const active = activePreset === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              data-testid={`cam-preset-${preset.id}`}
              onClick={() => onSelectPreset(preset.id)}
              className={`rounded-lg border px-2 py-1 font-mono text-[11px] font-medium transition ${
                active
                  ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200 shadow-[0_0_12px_rgba(34,211,238,0.2)]'
                  : 'border-slate-700/80 bg-slate-900/70 text-slate-300 hover:border-cyan-400/35 hover:text-white'
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      {/* Heading Readout + Reset Controls */}
      <div className="flex flex-wrap items-center gap-2">
        <div
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900/80 px-2.5 py-1 font-mono text-[11px] text-slate-200"
          title="Commanded visual heading (not encoder feedback)"
        >
          <Compass className="h-3.5 w-3.5 text-cyan-300" />
          <span>HDG {String(headingDeg).padStart(3, '0')}°</span>
        </div>

        <button
          type="button"
          onClick={onResetCamera}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-900/80 px-2.5 py-1 text-[11px] font-medium text-slate-300 transition hover:border-cyan-400/40 hover:text-white"
          title="Reset camera angle & zoom"
        >
          <RotateCcw className="h-3 w-3" />
          Reset Cam
        </button>

        <button
          type="button"
          onClick={onResetPose}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-900/80 px-2.5 py-1 text-[11px] font-medium text-slate-300 transition hover:border-cyan-400/40 hover:text-white"
          title="Return 3D car model to origin"
        >
          <LocateFixed className="h-3 w-3" />
          Origin
        </button>
      </div>
    </div>
  );
}
