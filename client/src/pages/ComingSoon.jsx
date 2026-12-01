import { Link } from 'react-router';

/** Placeholder for pages built in the next step (booking flow, tracking). */
export default function ComingSoon({ title }) {
  return (
    <div className="space-y-3 p-6 text-center">
      <h1 className="text-2xl font-bold">{title}</h1>
      <p className="text-ink/70">This page is coming in the next step.</p>
      <Link to="/menu" className="inline-block rounded-full bg-brand px-5 py-2 font-semibold text-white">See the menu</Link>
    </div>
  );
}
