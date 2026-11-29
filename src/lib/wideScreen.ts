// Very wide screens (an ultrawide or a 4K monitor without scaling): the site grows with the screen
// instead of a small column in a sea of black. Only from 2200 px wide, so ordinary screens are
// never touched; the pages with an interactive map (it fills the screen already, and its clicks
// must land where they are drawn) stay as they are. The sizes are in index.css (html[data-wide]).

/** Pages whose Leaflet map must not be zoomed: the map, and Notiser with its place editor */
const MAP_PAGES = [/^\/karta\b/, /^\/alerts\b/];

export const wideZoomAllowed = (pathname: string) => !MAP_PAGES.some((re) => re.test(pathname));
