# RoadMap

RoadMap is a browser-based driving route editor. Draw the roads you want to take, adjust your stops, and share the exact route you saved.

## Why RoadMap exists

When planning a drive around specific roads, adding stops only goes so far. Google Maps can pick different roads between those stops. Drawing a long route on a phone also means lifting your finger to pan or zoom, then finding where you left off.

RoadMap lets you sketch the route in sections. Pan or zoom between strokes, resume from the last point, and tap **Finish** when the route is complete. The first and last points become the start and destination. RoadMap adds editable waypoints and tries to match your sketch to drivable roads. You can also keep the drawn line.

The editor runs on an OpenStreetMap-based map. Share a RoadMap link to reopen the exact saved line, export KML to view the line on another map, or open the stops in Google Maps for directions.

## Run locally

With Node.js 22 or later, run `npm start` from this folder and open [RoadMap on localhost](http://127.0.0.1:4173). Run `npm test` to check route sharing, coordinate entry, and waypoint insertion. In Windows PowerShell, use `npm.cmd` if the npm PowerShell script is blocked.

Use the theme button in the header to switch between light and dark. RoadMap follows your system setting until you choose a theme, then remembers your choice in that browser.

## Edit and share a route

RoadMap opens with empty start and destination fields. Select **Load example route** to try the editor with a sample drive.

On a phone, tap the route bar to see the stops. Drag the handle up for the full list or down to return to the map. Use **Draw** from the route bar and **Route preview & Maps** in the expanded panel.

1. Choose **New route**, then set your start and destination by searching for a place, entering `latitude, longitude`, or picking on the map.
2. Use **Add waypoint** to route through an additional road. A waypoint picked on the map is inserted along the nearest current leg. A waypoint chosen by search is inserted before the destination. Drag an existing pin to move it, or use its remove button to take it out of the route.
3. Choose **Share route** and copy the link. It stores the route's full saved geometry, pins, and summary in the URL fragment. Opening the link does not ask the routing service to calculate the route again.

To sketch a route, select **Draw** and trace the first stretch of road. Lift your finger to pause and move or zoom the map. Tap **Continue drawing** and resume from the green dot. Use the end button to return to that dot if it has scrolled out of view. Tap **Finish** when the full route is drawn. RoadMap creates waypoints and tries to match the line to drivable roads. If matching fails on a new route, RoadMap keeps the original drawing. When you draw over an existing route, choose **Keep drawn line** to save the sketch. A saved sketch shows its distance and leaves the driving-time estimate blank.

Use **Show current location** to add a blue position marker. To start a route from that position, open the **Start** stop and choose **Use current location**. Location requires permission in the browser and works on localhost or HTTPS.

At street zoom, the **Places** layer adds businesses and landmarks from [Overture Maps](https://docs.overturemaps.org/guides/places/). When picking a stop on the map you can tap an Overture place to use its coordinates. The place field also accepts coordinates and full Google Maps links with a selected place's coordinates. Pins show where you placed them. A dotted connector shows where the driving route enters or leaves the road near a pin.

Shared links use the address where you created them. Use the production URL to create links for people outside your local network.

## Export to Google Maps

- **View full route in RoadMap** fits the saved line without leaving the editor. **Copy Google Maps link** lets you paste directions into a browser. **Open in Google Maps** hands off to Google, which may start navigation on mobile. RoadMap keeps up to three intermediate stops in route order for mobile browsers, prioritizing detours. Google calculates the roads between them. For the exact saved line, share the RoadMap link or export KML.
- **Export KML** downloads the complete saved line and all its pins. To display it on a Google basemap, import the file into a layer in [Google My Maps](https://support.google.com/mymaps/answer/3024836). The file displays a map overlay.

## Map and routing

The map-view picker has Streets and Terrain basemaps, plus 2D, raised buildings, and a globe. Transit and Biking highlight available OpenStreetMap rail lines, stops, and cycleways. Live traffic and Street View open Google Maps at the visible area. You can also open the area in Google Maps and select air quality or wildfire layers where available.

RoadMap uses MapLibre GL JS and the [OpenFreeMap Liberty vector basemap](https://openfreemap.org/quick_start/), with OpenStreetMap raster tiles as a fallback. Terrain shading uses [Mapzen terrain tiles](https://registry.opendata.aws/terrain-tiles/). Place search uses [Photon](https://photon.komoot.io/) and falls back to [Open-Meteo and GeoNames](https://open-meteo.com/en/docs/geocoding-api) for cities and postcodes when address search is unavailable. Driving directions and pen matching use [FOSSGIS/OSRM](https://routing.openstreetmap.de/about.html).

## Publish on GitHub

1. Create an empty GitHub repository named `roadmap` with your preferred visibility. Leave the README, .gitignore, and license initialization options unchecked. [GitHub guide](https://docs.github.com/en/migrations/importing-source-code/using-the-command-line-to-import-source-code/adding-locally-hosted-code-to-github)
2. Open PowerShell in the project folder. Replace `YOUR-USERNAME` with your GitHub username or organization.

   ```powershell
   Set-Location D:\GMAP
   git init -b main
   git add .
   git status --short
   git commit -m "Initial RoadMap release"
   git remote add origin https://github.com/YOUR-USERNAME/roadmap.git
   git push -u origin main
   ```

## Deploy on Vercel

1. In Vercel, choose **Add New → Project**, connect GitHub, and import the `roadmap` repository. [Vercel Git deployments](https://vercel.com/docs/git)
2. Keep the repository root. The included `vercel.json` selects the **Other** framework preset, runs `npm run build`, and serves the static files in `dist`. Use the optional address search setting below if Photon is unavailable. [Vercel build settings](https://vercel.com/docs/builds/configure-a-build)
3. Choose **Deploy**. Open the production URL, draw a route, and test a **Share route** link from that address on your phone.

Use `npm run build` to generate the same static files locally. The build copies the page, browser code, and assets into `dist`.

### Hosted address search

For an alternative to the Photon demo, create a [Maps only key at overpass.ch](https://overpass.ch/docs#authentication) and allow your production domain as a referrer. In Vercel, add it as `ROADMAP_OVERPASS_MAPS_KEY` under **Settings ? Environment Variables**, select **Production**, then deploy. The build publishes this referrer-restricted browser key in its search configuration. The city and postcode fallback works without a key for non-commercial use.
