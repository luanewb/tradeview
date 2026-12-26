type Listener = () => void;

const listeners = new Set<Listener>();

export function onExternalSettingChange(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function emitExternalSettingChange(): void {
  for (const listener of listeners) {
    listener();
  }
}
