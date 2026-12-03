import { AlertCircle } from 'lucide-react';

export function FormError({ message }: { message: string }) {
  return message ? (
    <div role="alert" className="form-error">
      <AlertCircle size={17} />
      {message}
    </div>
  ) : null;
}
