import { Navigate, Route, Router } from '@solidjs/router';
import { AppShell } from '@/components/AppShell';
import { CatalogPage } from '@/pages/CatalogPage';
import { LoginPage } from '@/pages/LoginPage';
import { ModulesPage } from '@/pages/ModulesPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { RulesPage } from '@/pages/RulesPage';
import { TripsPage } from '@/pages/TripsPage';

export function App() {
  return (
    <Router root={AppShell}>
      <Route path="/" component={() => <Navigate href="/trips" />} />
      <Route path="/trips" component={TripsPage} />
      <Route path="/catalog" component={CatalogPage} />
      <Route path="/modules" component={ModulesPage} />
      <Route path="/rules" component={RulesPage} />
      <Route path="/login" component={LoginPage} />
      <Route path="*404" component={NotFoundPage} />
    </Router>
  );
}
