import { FormEvent, useState } from 'react';
import { DependencyType, ServiceDto } from '../types';

interface AddDependencyFormProps {
  services: ServiceDto[];
  onAddDependency: (payload: {
    sourceServiceId: string;
    targetServiceId: string;
    dependencyType: DependencyType;
    redundancyGroup?: string;
  }) => Promise<boolean>;
}

export function AddDependencyForm({ services, onAddDependency }: AddDependencyFormProps) {
  const [sourceServiceId, setSourceServiceId] = useState('');
  const [targetServiceId, setTargetServiceId] = useState('');
  const [dependencyType, setDependencyType] = useState<DependencyType>('HARD');
  const [redundancyGroup, setRedundancyGroup] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!sourceServiceId || !targetServiceId) return;
    const ok = await onAddDependency({
      sourceServiceId,
      targetServiceId,
      dependencyType,
      redundancyGroup: redundancyGroup.trim() || undefined,
    });
    if (ok) {
      setRedundancyGroup('');
    }
  };

  return (
    <form className="panel-section" onSubmit={handleSubmit}>
      <h3>Add Dependency (Provider → Dependent)</h3>
      <div className="form-row">
        <select value={sourceServiceId} onChange={(e) => setSourceServiceId(e.target.value)}>
          <option value="">Select Provider (source)...</option>
          {services.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <select value={targetServiceId} onChange={(e) => setTargetServiceId(e.target.value)}>
          <option value="">Select Dependent (target)...</option>
          {services.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <select
          value={dependencyType}
          onChange={(e) => setDependencyType(e.target.value as DependencyType)}
        >
          <option value="HARD">HARD</option>
          <option value="SOFT">SOFT</option>
        </select>
        <input
          placeholder="Redundancy group (optional)"
          value={redundancyGroup}
          onChange={(e) => setRedundancyGroup(e.target.value)}
        />
        <button type="submit">Add Edge</button>
      </div>
    </form>
  );
}

