import { fromArrayBuffer } from "geotiff";
import proj4 from "proj4";

if (typeof window !== "undefined") {
  window.WCPPGeoTiff = { fromArrayBuffer, proj4 };
}
