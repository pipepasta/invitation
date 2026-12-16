// The app Void generates from routes/, which the tests drive through its fetch handler.
declare module 'virtual:void-routes' {
  const app: import('hono').Hono;
  export default app;
}
