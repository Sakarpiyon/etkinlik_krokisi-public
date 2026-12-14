import React from 'react';
import { AppState } from '../types';
import MapEditor from './MapEditor';

interface RoadDesignerProps {
  state: AppState;
  onUpdateState: (newState: Partial<AppState>) => void;
  onScanStatusChange?: (status: { active: boolean; nextName?: string; isPaused: boolean }) => void;
  onScanControlsChange?: (controls: { togglePause: () => void; cancel: () => void }) => void;
}

const RoadDesigner: React.FC<RoadDesignerProps> = ({
  state,
  onUpdateState,
  onScanStatusChange,
  onScanControlsChange
}) => {
  return (
    <MapEditor
      state={state}
      onUpdateState={onUpdateState}
      onScanStatusChange={onScanStatusChange}
      onScanControlsChange={onScanControlsChange}
      mode="road"
    />
  );
};

export default RoadDesigner;
