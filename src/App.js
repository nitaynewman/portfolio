import { lazy, Suspense } from 'react';
import { BrowserRouter as Router, Route, Switch, useLocation } from 'react-router-dom';
import SpinnerFullPage from './components/SpinnerFullPage';
import AdminAddProject from './Admin';
const Home = lazy(() => import('./Home/Home'));
const Python = lazy(() => import('./python/pyHome'));
const JavaScript = lazy(() => import('./Java-Script/JavaScript'));
const ReactPage = lazy(() => import('./React/React'));
const Contact = lazy(() => import('./contact/contact'));
const Security = lazy(() => import('./Security/Security'));
const NotFound = lazy(() => import('./not_found'));

// keyed by path, so every page change replays one short fade
function PageFade({ children }) {
  const { pathname } = useLocation();
  return <div className="page-fade" key={pathname}>{children}</div>;
}

function App() {
  return (
    <Router>
      <div className="App">
        <Suspense fallback={<SpinnerFullPage />}>
        <PageFade>
        <Switch>
          <Route exact path='/'>
            <Home />
          </Route>
          <Route exact path='/Python'>
            <Python />
          </Route>
          <Route exact path='/Js'>
            <JavaScript />
          </Route>
          <Route exact path='/React'>
            <ReactPage />
          </Route>
          <Route exact path='/Security'>
            <Security />
          </Route>
          <Route exact path='/contact'>
            <Contact />
          </Route>
          <Route exact path='/admin'>
            <AdminAddProject />
          </Route>
          <Route>
            <NotFound />
          </Route>
        </Switch>
        </PageFade>
        </Suspense>
      </div>
    </Router>
  );
}

export default App;
