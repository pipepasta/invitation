// The site icons and every image of the guest screen except the seal, which comes from the content
// file. The client entry imports this module, so the client build emits each image under a
// content-hashed name; the server pages import it too and get the same names for their HTML.
import card from './assets/ai/card.webp';
import blackberry from './assets/bosch/blackberry.webp';
import cherries from './assets/bosch/cherries.webp';
import elephant from './assets/bosch/elephant.webp';
import fig from './assets/bosch/fig.webp';
import frame from './assets/bosch/frame.webp';
import garden from './assets/bosch/garden-blue.webp';
import giraffe from './assets/bosch/giraffe.webp';
import goldfinch from './assets/bosch/goldfinch.webp';
import grapes from './assets/bosch/grapes.webp';
import hoopoe from './assets/bosch/hoopoe.webp';
import kingfisher from './assets/bosch/kingfisher.webp';
import kingfisherFlight from './assets/bosch/kingfisher-flight.webp';
import liner from './assets/bosch/liner.webp';
import orange from './assets/bosch/orange.webp';
import orbRabbits from './assets/bosch/orb-rabbits.webp';
import owl from './assets/bosch/owl.webp';
import peach from './assets/bosch/peach.webp';
import pear from './assets/bosch/pear.webp';
import pomegranate from './assets/bosch/pomegranate.webp';
import strawberry from './assets/bosch/strawberry.webp';
import triptychClosed from './assets/bosch/triptych-closed.webp';
import unicorn from './assets/bosch/unicorn.webp';
import venueBase from './assets/bosch/venue-base.webp';
import venueBird1 from './assets/bosch/venue-bird-1.webp';
import venueBird2 from './assets/bosch/venue-bird-2.webp';
import venueBird3 from './assets/bosch/venue-bird-3.webp';
import venueBoat from './assets/bosch/venue-boat.webp';
import venueLight from './assets/bosch/venue-light.webp';
import wingLeft from './assets/bosch/wing-left.webp';
import wingRight from './assets/bosch/wing-right.webp';
import envFlap from './assets/env-flap.webp';
import envFlapBack from './assets/env-flap-back.webp';
import envPocket from './assets/env-pocket.webp';
import envShadow from './assets/env-shadow.webp';
import appleTouchIcon from './assets/icons/apple-touch-icon.png';
// ?no-inline: small enough that Vite would turn it into a data URL otherwise.
import favicon from './assets/icons/favicon.png?no-inline';
import paperCard from './assets/paper-card.jpg';

export const images = {
  appleTouchIcon,
  blackberry,
  card,
  cherries,
  elephant,
  envFlap,
  envFlapBack,
  envPocket,
  envShadow,
  favicon,
  fig,
  frame,
  garden,
  giraffe,
  goldfinch,
  grapes,
  hoopoe,
  kingfisher,
  kingfisherFlight,
  liner,
  orbRabbits,
  orange,
  owl,
  paperCard,
  peach,
  pear,
  pomegranate,
  strawberry,
  triptychClosed,
  unicorn,
  venueBase,
  venueBird1,
  venueBird2,
  venueBird3,
  venueBoat,
  venueLight,
  wingLeft,
  wingRight,
};
