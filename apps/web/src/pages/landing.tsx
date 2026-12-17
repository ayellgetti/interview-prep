import { Button, Card } from '@interviewforge/ui';
import { Link } from 'react-router-dom';

const categories = [
  ['Programming Fundamentals', 'OOP, SOLID, design patterns, clean code.'],
  ['Frontend Development', 'HTML, CSS, JavaScript, TypeScript, React, Angular.'],
  ['Backend Development', 'Node.js, PHP, APIs, SQL and NoSQL databases.'],
  ['Data Structures & Algorithms', 'Patterns, practice problems, an in-browser playground.'],
  ['System Design & Architecture', 'High-level and low-level design with diagrams.'],
  ['Artificial Intelligence', 'LLMs, RAG, agents, prompt engineering, AI tooling.'],
  ['Machine Learning', 'Models, evaluation, deployment, MLOps.'],
  ['Data Analytics & BI', 'SQL, Power BI, Tableau, modeling, dashboards.'],
] as const;

export function LandingPage() {
  return (
    <div className="space-y-16">
      <section className="space-y-6 py-8 text-center">
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">Master skills. Practice smarter. Crack interviews.</h1>
        <p className="mx-auto max-w-2xl text-muted-foreground">
          One place to learn the concepts, practice the problems, understand the architecture, and rehearse the interview.
        </p>
        <div className="flex justify-center gap-3">
          <Button asChild size="lg"><Link to="/register">Get started free</Link></Button>
          <Button asChild variant="outline" size="lg"><Link to="/login">Log in</Link></Button>
        </div>
      </section>
      <section aria-labelledby="cats" className="space-y-6">
        <h2 id="cats" className="text-xl font-semibold">What you can prepare for</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {categories.map(([t, d]) => (
            <Card key={t}>
              <h3 className="font-medium">{t}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{d}</p>
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}
