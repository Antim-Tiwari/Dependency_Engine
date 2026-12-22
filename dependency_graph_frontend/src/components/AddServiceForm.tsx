import { FormEvent, useState } from 'react';
import { NodeType } from '../types';

interface AddServiceFormProps {
  onAddService: (name: string, type: NodeType) => Promise<boolean>;
}

export function AddServiceForm({ onAddService }: AddServiceFormProps) {
  const [name, setName] = useState('');
  const [type, setType] = useState<NodeType>('SERVICE');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const ok = await onAddService(name.trim(), type);
    if (ok) {
      setName('');
    }
  };

  return (
    <form className="panel-section" onSubmit={handleSubmit}>
      <h3>Add Service</h3>
      <div className="form-row">
        <input
          placeholder="e.g. Auth Service"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <select value={type} onChange={(e) => setType(e.target.value as NodeType)}>
          <option value="DATABASE">DATABASE</option>
          <option value="SERVICE">SERVICE</option>
          <option value="QUEUE">QUEUE</option>
          <option value="CLIENT">CLIENT</option>
          <option value="EXTERNAL">EXTERNAL</option>
        </select>
        <button type="submit">Register Service</button>
      </div>
    </form>
  );
}

