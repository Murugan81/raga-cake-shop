import { Link } from 'react-router';

export default function NotFound() {
  return (
    <div className="space-y-3 p-6 text-center">
      <h1 className="text-2xl font-bold">Page not found</h1>
      <Link to="/" className="inline-block rounded-full bg-brand px-5 py-2 font-semibold text-white">Go home</Link>
    </div>
  );
}
