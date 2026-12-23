import { images } from './images';

/** The strawberry in the browser tab and on the phone's home screen, the same for every page's head. */
export function SiteIcons() {
  return (
    <>
      <link rel="icon" type="image/png" sizes="32x32" href={images.favicon} />
      <link rel="apple-touch-icon" href={images.appleTouchIcon} />
    </>
  );
}
