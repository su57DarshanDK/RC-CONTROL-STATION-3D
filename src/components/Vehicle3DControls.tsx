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
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] bg-[var(--surface-panel)] px-3 py-2 transition-colors sm:px-4">
      {/* Camera Angle Presets */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 inline-flex items-center gap-1 font-mono text-[10px] font-semibold tracking-wider text-[var(--text-secondary)] uppercase">
          <Camera className="h-3.5 w-3.5 text-[var(--text-primary)]" />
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
              className={`rounded border px-2 py-1 font-mono text-[11px] font-medium transition-colors ${
                active
                  ? 'border-[var(--accent-border)] bg-[var(--accent)] text-[#FFFFFF]'
                  : 'border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)]'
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
          className="inline-flex items-center gap-1.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-secondary)] px-2.5 py-1 font-mono text-[11px] font-semibold tabular-nums text-[var(--text-primary)]"
          title="Commanded visual heading (not encoder feedback)"
        >
          <Compass className="h-3.5 w-3.5 text-[var(--accent)]" />
          <span>HDG {String(headingDeg).padStart(3, '0')}°</span>
        </div>

        <button
          type="button"
          onClick={onResetCamera}
          className="inline-flex items-center gap-1 rounded border border-[var(--border-hairline)] bg-[var(--surface-elevated)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)]"
          title="Reset camera angle & zoom"
        >
          <RotateCcw className="h-3 w-3" />
          Reset Cam
        </button>

        <button
          type="button"
          onClick={onResetPose}
          className="inline-flex items-center gap-1 rounded border border-[var(--border-hairline)] bg-[var(--surface-elevated)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)]"
          title="Return 3D car model to origin"
        >
          <LocateFixed className="h-3 w-3" />
          Origin
        </button>
      </div>
    </div>
  );
}
