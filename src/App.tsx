import { Navigate, Route, Router } from '@solidjs/router';
import { AppShell } from '@/components/AppShell';
import { RequireAuth } from '@/components/RequireAuth';
import { CatalogPage } from '@/pages/CatalogPage';
import { DestinationDetailPage } from '@/pages/DestinationDetailPage';
import { DestinationsPage } from '@/pages/DestinationsPage';
import { LoginPage } from '@/pages/LoginPage';
import { ModulesPage } from '@/pages/ModulesPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { RulesPage } from '@/pages/RulesPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { TripDetailPage } from '@/pages/TripDetailPage';
import { TripsPage } from '@/pages/TripsPage';

export function App() {
  return (
    <Router root={AppShell}>
      <Route path="/" component={() => <Navigate href="/trips" />} />
      <Route
        path="/trips"
        component={() => (
          <RequireAuth>
            <TripsPage />
          </RequireAuth>
        )}
      />
      <Route
        path="/trips/:id"
        component={() => (
          <RequireAuth>
            <TripDetailPage />
          </RequireAuth>
        )}
      />
      <Route
        path="/destinations"
        component={() => (
          <RequireAuth>
            <DestinationsPage />
          </RequireAuth>
        )}
      />
      <Route
        path="/destinations/:id"
        component={() => (
          <RequireAuth>
            <DestinationDetailPage />
          </RequireAuth>
        )}
      />
      <Route
        path="/catalog"
        component={() => (
          <RequireAuth>
            <CatalogPage />
          </RequireAuth>
        )}
      />
      <Route
        path="/modules"
        component={() => (
          <RequireAuth>
            <ModulesPage />
          </RequireAuth>
        )}
      />
      <Route
        path="/rules"
        component={() => (
          <RequireAuth>
            <RulesPage />
          </RequireAuth>
        )}
      />
      <Route
        path="/settings"
        component={() => (
          <RequireAuth>
            <SettingsPage />
          </RequireAuth>
        )}
      />
      <Route path="/login" component={LoginPage} />
      <Route path="*404" component={NotFoundPage} />
    </Router>
  );
}
