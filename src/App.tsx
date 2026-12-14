import { Navigate, Route, Router, useParams } from '@solidjs/router';
import { AppShell } from '@/components/AppShell';
import { RequireAuth } from '@/components/RequireAuth';
import { CatalogPage } from '@/pages/CatalogPage';
import { ChangeSetsPage } from '@/pages/ChangeSetsPage';
import { DestinationDetailPage } from '@/pages/DestinationDetailPage';
import { DestinationsPage } from '@/pages/DestinationsPage';
import { EmergencySharePage } from '@/pages/EmergencySharePage';
import { GalleryPage } from '@/pages/GalleryPage';
import { ListsLayout } from '@/pages/ListsLayout';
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
        path="/trips/:id/today"
        component={() => {
          const params = useParams<{ id: string }>();
          return <Navigate href={`/trips/${params.id}?view=today`} />;
        }}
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
        path="/gallery"
        component={() => (
          <RequireAuth>
            <GalleryPage />
          </RequireAuth>
        )}
      />
      <Route path="/lists" component={ListsLayout}>
        <Route path="/" component={() => <Navigate href="/lists/catalog" />} />
        <Route path="/catalog" component={CatalogPage} />
        <Route path="/modules" component={ModulesPage} />
        <Route path="/rules" component={RulesPage} />
      </Route>
      {/* Legacy top-level redirects */}
      <Route path="/catalog" component={() => <Navigate href="/lists/catalog" />} />
      <Route path="/modules" component={() => <Navigate href="/lists/modules" />} />
      <Route path="/rules" component={() => <Navigate href="/lists/rules" />} />
      <Route
        path="/changes"
        component={() => (
          <RequireAuth>
            <ChangeSetsPage />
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
      <Route path="/emergency-share/:token" component={EmergencySharePage} />
      <Route path="/login" component={LoginPage} />
      <Route path="*404" component={NotFoundPage} />
    </Router>
  );
}
