import { Camera, Compass, LocateFixed, RotateCcw, Sliders } from 'lucide-react';
import type { RenderQualityMode } from '../three/renderQuality';
import type { CameraPreset } from '../types/controller';

interface Vehicle3DControlsProps {
  activePreset: CameraPreset;
  headingDeg: number;
  qualityMode: RenderQualityMode;
  onQualityModeChange: (mode: RenderQualityMode) => void;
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

const QUALITY_OPTIONS: Array<{ id: RenderQualityMode; label: string; title: string }> = [
  { id: 'performance', label: 'PERF', title: 'Performance mode: lighter shadows and lower DPR' },
  { id: 'high', label: 'HIGH', title: 'High quality PBR materials and balanced shadows' },
  { id: 'ultra', label: 'ULTRA', title: 'Ultra detail, high-res shadow maps and reflections' },
];

export function Vehicle3DControls({
  activePreset,
  headingDeg,
  qualityMode,
  onQualityModeChange,
  onSelectPreset,
  onResetCamera,
  onResetPose,
}: Vehicle3DControlsProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] bg-[var(--surface-panel)] px-3 py-2 transition-colors sm:px-3.5">
      {/* Camera Angle Presets */}
      <div className="flex flex-wrap items-center gap-1">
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
              className={`rounded border px-2 py-0.5 font-mono text-[10px] font-medium transition-colors ${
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

      {/* Compact Rendering Quality Selector + Heading + Reset Controls */}
      <div className="flex flex-wrap items-center gap-1.5">
        <div
          role="group"
          aria-label="3D Rendering Quality"
          data-testid="quality-mode-selector"
          className="inline-flex items-center gap-0.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-secondary)] p-0.5 font-mono text-[10px]"
        >
          <Sliders className="mx-1 h-3 w-3 text-[var(--text-secondary)]" />
          {QUALITY_OPTIONS.map((opt) => {
            const active = qualityMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                data-testid={`quality-mode-${opt.id}`}
                aria-pressed={active}
                title={opt.title}
                onClick={() => onQualityModeChange(opt.id)}
                className={`rounded-[3px] px-1.5 py-0.5 font-semibold transition-colors ${
                  active
                    ? 'bg-[var(--accent)] text-[#FFFFFF]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div
          className="inline-flex items-center gap-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-secondary)] px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-[var(--text-primary)]"
          title="Commanded visual heading (not encoder feedback)"
        >
          <Compass className="h-3 w-3 text-[var(--accent)]" />
          <span>HDG {String(headingDeg).padStart(3, '0')}°</span>
        </div>

        <button
          type="button"
          onClick={onResetCamera}
          className="inline-flex items-center gap-1 rounded border border-[var(--border-hairline)] bg-[var(--surface-elevated)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)]"
          title="Reset camera angle & zoom"
        >
          <RotateCcw className="h-3 w-3" />
          Reset Cam
        </button>

        <button
          type="button"
          onClick={onResetPose}
          className="inline-flex items-center gap-1 rounded border border-[var(--border-hairline)] bg-[var(--surface-elevated)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)]"
          title="Return 3D car model to origin"
        >
          <LocateFixed className="h-3 w-3" />
          Origin
        </button>
      </div>
    </div>
  );
}
