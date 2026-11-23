
import { useEffect, useMemo, useRef, useState } from "react";
import {
  MapContainer,
  TileLayer,
  Marker,
  Tooltip,
  Polyline,
  Circle,
  useMap,
} from "react-leaflet";

import L from "leaflet";
import type { Marker as LeafletMarker } from "leaflet";

import "leaflet/dist/leaflet.css";
import "./HopRelationshipMap.css";
import { point, distance, midpoint } from "@turf/turf";

/* =====================================================
   CONFIGURATION
===================================================== */

const CENTER: L.LatLngExpression = [33.6844, 73.0479];
const RADIUS_METERS = 500_000;
const MAX_HOP = 5;
const HOP_INTERVAL = 1800;
const MIN_LABEL_ZOOM = 5;

/* =====================================================
   TYPES
===================================================== */

interface Entity {
  id: string;
  uri: string;
  label: string;
  type: string;
  lat: number;
  lng: number;
  hop: number;
  parentId: string | null;
}

interface Relationship {
  from: string;
  to: string;
  hop: number;
  label: string;
}

/* =====================================================
   ROOT ENTITY
===================================================== */

const rootEntity: Entity = {
  id: "isb",
  uri: "http://example.org/location/islamabad",
  label: "Islamabad",
  type: "Capital",
  lat: 33.6844,
  lng: 73.0479,
  hop: 0,
  parentId: null,
};

/* =====================================================
   10 DUMMY LOCATIONS
===================================================== */

const locations: Entity[] = [
  {
    id: "rwp",
    uri: "http://example.org/location/rawalpindi",
    label: "IV Corps",
    type: "City",
    lat: 33.5651,
    lng: 73.0169,
    hop: 1,
    parentId: "isb",
  },
  {
    id: "txl",
    uri: "http://example.org/location/taxila",
    label: "3 Medium Regiment Artillery",
    type: "Heritage Site",
    lat: 33.7463,
    lng: 72.8397,
    hop: 1,
    parentId: "isb",
  },
  {
    id: "mur",
    uri: "http://example.org/location/murree",
    label: "17 Locating Regiment Artillery",
    type: "Hill Station",
    lat: 33.907,
    lng: 73.3943,
    hop: 2,
    parentId: "rwp",
  },
  {
    id: "abt",
    uri: "http://example.org/location/abbottabad",
    label: "9th Horse (Arabian Horse)",
    type: "City",
    lat: 34.1688,
    lng: 73.2215,
    hop: 2,
    parentId: "txl",
  },
  {
    id: "chk",
    uri: "http://example.org/location/chakwal",
    label: "61 Medium Regiment Artillery",
    type: "District",
    lat: 32.9333,
    lng: 72.8585,
    hop: 2,
    parentId: "rwp",
  },
  {
    id: "psh",
    uri: "http://example.org/location/peshawar",
    label: "57th Lancers",
    type: "Regional Hub",
    lat: 34.0151,
    lng: 71.5249,
    hop: 3,
    parentId: "abt",
  },
  {
    id: "jhl",
    uri: "http://example.org/location/jhelum",
    label: "172 MBRL Regiment",
    type: "City",
    lat: 32.9405,
    lng: 73.7276,
    hop: 3,
    parentId: "chk",
  },
  {
    id: "mwl",
    uri: "http://example.org/location/mianwali",
    label: "314 Assault Engineers Battalion",
    type: "District",
    lat: 32.5839,
    lng: 71.5436,
    hop: 4,
    parentId: "psh",
  },
  {
    id: "srg",
    uri: "http://example.org/location/sargodha",
    label: "104 Engineer Battalion",
    type: "City",
    lat: 32.0836,
    lng: 72.6711,
    hop: 4,
    parentId: "jhl",
  },
  {
    id: "fsd",
    uri: "http://example.org/location/faisalabad",
    label: "21 Engineer Battalion",
    type: "City",
    lat: 31.4504,
    lng: 73.135,
    hop: 5,
    parentId: "srg",
  },
];

/* =====================================================
   RELATIONSHIPS
===================================================== */

const relationships: Relationship[] = [
  { from: "isb", to: "rwp", hop: 1, label: "CONNECTED_TO" },
  { from: "isb", to: "txl", hop: 1, label: "NEAR_TO" },

  { from: "rwp", to: "mur", hop: 2, label: "CONNECTED_TO" },
  { from: "txl", to: "abt", hop: 2, label: "NEAR_TO" },
  { from: "rwp", to: "chk", hop: 2, label: "RELATED_TO" },

  { from: "abt", to: "psh", hop: 3, label: "CONNECTED_TO" },
  { from: "chk", to: "jhl", hop: 3, label: "RELATED_TO" },

  { from: "psh", to: "mwl", hop: 4, label: "CONNECTED_TO" },
  { from: "jhl", to: "srg", hop: 4, label: "RELATED_TO" },

  { from: "srg", to: "fsd", hop: 5, label: "CONNECTED_TO" },
];

/* =====================================================
   COLORS
===================================================== */

const TYPE_COLORS: Record<string, string> = {
  Capital: "#ef4444",
  City: "#3b82f6",
  "Heritage Site": "#f59e0b",
  "Hill Station": "#22c55e",
  "Regional Hub": "#a855f7",
  District: "#0891b2",
};

const HOP_COLORS: Record<number, string> = {
  1: "#0891b2",
  2: "#65a30d",
  3: "#d97706",
  4: "#db2777",
  5: "#9333ea",
};

function getTypeColor(type: string): string {
  return TYPE_COLORS[type] ?? "#64748b";
}

/* =====================================================
   CUSTOM MARKER ICON
===================================================== */

function createMarkerIcon(entity: Entity): L.DivIcon {
  const color = getTypeColor(entity.type);

  return L.divIcon({
    className: "entity-marker-wrapper",
    html: `<div class="entity-pin" style="--pin-color:${color}"></div>`,
    iconSize: [24, 24],
    iconAnchor: [12, 12],
    tooltipAnchor: [0, -14],
  });
}

/* =====================================================
   MAP RESIZE FIX
===================================================== */

function MapResizeFix() {
  const map = useMap();

  useEffect(() => {
    const container = map.getContainer();

    const observer = new ResizeObserver(() => {
      map.invalidateSize({ pan: false });
    });

    observer.observe(container);

    const frame = requestAnimationFrame(() => {
      map.invalidateSize({ pan: false });
    });

    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [map]);

  return null;
}

/* =====================================================
   TOOLTIP SCALE CONTROLLER
===================================================== */

function TooltipScaleController() {
  const map = useMap();

  useEffect(() => {
    const updateScale = () => {
      const zoom = map.getZoom();

      const scale = Math.min(
        1,
        Math.max(0.5, 0.5 + (zoom - 5) * 0.125)
      );

      const container = map.getContainer();

      container.style.setProperty(
        "--tooltip-scale",
        String(scale)
      );

      container.classList.toggle(
        "is-low-zoom",
        zoom < MIN_LABEL_ZOOM
      );
    };

    updateScale();

    map.on("zoom", updateScale);
    map.on("zoomend", updateScale);

    return () => {
      map.off("zoom", updateScale);
      map.off("zoomend", updateScale);
    };
  }, [map]);

  return null;
}

/* =====================================================
   HOP CAMERA CONTROLLER
===================================================== */

interface HopCameraProps {
  visibleEntities: Entity[];
  visibleHop: number;
}

function HopCamera({
  visibleEntities,
  visibleHop,
}: HopCameraProps) {
  const map = useMap();

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (visibleHop === 0) {
        map.flyTo(
          [rootEntity.lat, rootEntity.lng],
          11,
          {
            animate: true,
            duration: 1.2,
          }
        );

        return;
      }

      const coordinates: L.LatLngTuple[] =
        visibleEntities.map((entity) => [
          entity.lat,
          entity.lng,
        ]);

      if (coordinates.length === 0) return;

      const bounds = L.latLngBounds(coordinates);

      map.flyToBounds(bounds, {
        paddingTopLeft: [80, 110],
        paddingBottomRight: [100, 70],
        maxZoom: 11,
        animate: true,
        duration: 1.5,
      });

      map.once("moveend", () => {
        if (map.getZoom() < 5) {
          map.setZoom(5);
        }
      });
    }, 150);

    return () => window.clearTimeout(timer);
  }, [map, visibleEntities, visibleHop]);

  return null;
}

/* =====================================================
   ENTITY MARKER
===================================================== */

interface EntityMarkerProps {
  entity: Entity;
}

function EntityMarker({ entity }: EntityMarkerProps) {
  const markerRef = useRef<L.Marker | null>(null);

  const showTooltip = () => {
    markerRef.current
      ?.getTooltip()
      ?.getElement()
      ?.classList.add("lbl-peek");
  };

  const hideTooltip = () => {
    markerRef.current
      ?.getTooltip()
      ?.getElement()
      ?.classList.remove("lbl-peek");
  };

  return (
    <Marker
      ref={markerRef}
      position={[entity.lat, entity.lng]}
      icon={createMarkerIcon(entity)}
      zIndexOffset={entity.hop === 0 ? 1000 : entity.hop * 10}
      eventHandlers={{
        mouseover: showTooltip,
        mouseout: hideTooltip,
        click: () => {
          window.dispatchEvent(
            new CustomEvent("entity-selected", {
              detail: entity,
            })
          );
        },
      }}
    >
      <Tooltip
        permanent
        direction="top"
        offset={[0, -9]}
        className="lbl"
        opacity={1}
        interactive={false}
      >
        <div className="lbl-inner">
          <b>{entity.label}</b>
          <span className="type">{entity.type}</span>
        </div>
      </Tooltip>
    </Marker>
  );
}

/* =====================================================
   RELATIONSHIP LINE + DISTANCE LABEL
===================================================== */

interface RelationshipLineProps {
  relationship: Relationship;
  source: Entity;
  target: Entity;
}

function RelationshipLine({
  relationship,
  source,
  target,
}: RelationshipLineProps) {
  const color = HOP_COLORS[relationship.hop];

  const sourcePoint = point([source.lng, source.lat]);
  const targetPoint = point([target.lng, target.lat]);

  const distanceKm = distance(
    sourcePoint,
    targetPoint,
    { units: "kilometers" }
  );

  const middle = midpoint(sourcePoint, targetPoint);
  const coordinates = middle.geometry.coordinates;

  const midpointPosition: L.LatLngTuple = [
    coordinates[1],
    coordinates[0],
  ];

  return (
    <Polyline
      positions={[
        [source.lat, source.lng],
        [target.lat, target.lng],
      ]}
      pathOptions={{
        color,
        weight: 3,
        opacity: 0.95,
        dashArray: "9 9",
        className: "hop-line",
        lineCap: "round",
        lineJoin: "round",
      }}
    >
      <Tooltip
        permanent
        direction="center"
        position={midpointPosition}
        className="distance-label"
        opacity={1}
        interactive={false}
      >
        <div className="distance-label-inner">
          <span className="distance-value">
            {distanceKm.toFixed(1)} km
          </span>
        </div>
      </Tooltip>
    </Polyline>
  );
}

/* =====================================================
   HOP DISCOVERY REPORT
===================================================== */

interface HopDiscoveryPanelProps {
  visibleHop: number;
  isPlaying: boolean;
  newEntities: Entity[];
  newRelationships: Relationship[];
  onPlayPause: () => void;
  onNextHop: () => void;
  onReplay: () => void;
}

function HopDiscoveryPanel({
  visibleHop,
  isPlaying,
  newEntities,
  newRelationships,
  onPlayPause,
  onNextHop,
  onReplay,
}: HopDiscoveryPanelProps) {
  const entityLookup = useMemo(() => {
    return new Map(
      [rootEntity, ...locations].map((entity) => [
        entity.id,
        entity,
      ])
    );
  }, []);

  const isInitial = visibleHop === 0;
  const isComplete = visibleHop >= MAX_HOP;

  return (
    <div className="hop-discovery-panel">
      <div className="discovery-header">
        <div className="discovery-heading">
          <span className="discovery-live-dot" />
          <span>INTELLIGENCE NETWORK</span>
        </div>

        <span className="discovery-mode">
          {isComplete ? "COMPLETE" : isPlaying ? "LIVE" : "PAUSED"}
        </span>
      </div>

      <div className="discovery-hop-row">
        <div>
          <div className="discovery-eyebrow">
            {isInitial ? "NETWORK STATUS" : "DISCOVERY REPORT"}
          </div>

          <div className="discovery-hop-title">
            {isInitial ? "Initializing" : `HOP ${visibleHop}`}
          </div>
        </div>

        <div className="discovery-hop-count">
          <strong>{visibleHop}</strong>
          <span>/ {MAX_HOP} HOPS</span>
        </div>
      </div>

      <div className="discovery-summary">
        {isInitial ? (
          <div className="discovery-empty">
            <span className="discovery-pulse" />
            Waiting for the first network expansion...
          </div>
        ) : (
          <>
            <div className="discovery-stat">
              <span className="discovery-stat-icon entity-icon">●</span>
              <div>
                <strong>{newEntities.length}</strong>
                <span>New entities discovered</span>
              </div>
            </div>

            <div className="discovery-stat">
              <span className="discovery-stat-icon relation-icon">⌁</span>
              <div>
                <strong>{newRelationships.length}</strong>
                <span>New relationships identified</span>
              </div>
            </div>
          </>
        )}
      </div>

      {!isInitial && (
        <>
          <div className="discovery-section-title">
            NEWLY DISCOVERED ENTITIES
          </div>

          {newEntities.length > 0 ? (
            <div className="discovery-entity-list">
              {newEntities.map((entity) => (
                <div className="discovery-entity" key={entity.id}>
                  <span
                    className="discovery-entity-dot"
                    style={{
                      background: getTypeColor(entity.type),
                    }}
                  />

                  <div className="discovery-entity-info">
                    <strong>{entity.label}</strong>
                    <span>{entity.type}</span>
                  </div>

                  <span className="discovery-new-tag">NEW</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="discovery-no-data">
              No new entities in this hop.
            </div>
          )}

          <div className="discovery-section-title relationship-title">
            NEW RELATIONSHIPS
          </div>

          {newRelationships.length > 0 ? (
            <div className="discovery-relation-list">
              {newRelationships.map((relationship, index) => {
                const source = entityLookup.get(relationship.from);
                const target = entityLookup.get(relationship.to);

                return (
                  <div
                    className="discovery-relation"
                    key={`${relationship.from}-${relationship.to}-${index}`}
                  >
                    <span
                      className="relation-color"
                      style={{
                        background: HOP_COLORS[relationship.hop],
                      }}
                    />

                    <div className="relation-description">
                      <strong>
                        {source?.label ?? relationship.from}
                        <span className="relation-arrow"> → </span>
                        {target?.label ?? relationship.to}
                      </strong>
                      <span>{relationship.label}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="discovery-no-data">
              No new relationships in this hop.
            </div>
          )}
        </>
      )}

      <div className="discovery-footer">
        <div className="discovery-footer-status">
          {isComplete
            ? "Network expansion completed"
            : isInitial
              ? "Preparing network expansion"
              : `Hop ${visibleHop} discovery completed`}
        </div>

        <div className="discovery-controls">
          <button
            type="button"
            onClick={onPlayPause}
            title={isPlaying ? "Pause expansion" : "Resume expansion"}
          >
            {isPlaying ? "Ⅱ" : "▶"}
            <span>{isPlaying ? "Pause" : "Play"}</span>
          </button>

          <button
            type="button"
            onClick={onNextHop}
            disabled={visibleHop >= MAX_HOP}
            title="Reveal next hop"
          >
            + <span>Next</span>
          </button>

          <button
            type="button"
            onClick={onReplay}
            title="Restart expansion"
          >
            ↻ <span>Replay</span>
          </button>
        </div>
      </div>
    </div>
  );
}

/* =====================================================
   MAIN COMPONENT
===================================================== */

export default function HopRelationshipMap() {
  const [visibleHop, setVisibleHop] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);

  /* -----------------------------------------------
     ENTITY LOOKUP
  ----------------------------------------------- */

  const entityLookup = useMemo(() => {
    return new Map<string, Entity>(
      [rootEntity, ...locations].map((entity) => [
        entity.id,
        entity,
      ])
    );
  }, []);

  /* -----------------------------------------------
     VISIBLE ENTITIES
  ----------------------------------------------- */

  const visibleEntities = useMemo(
    () => [
      rootEntity,
      ...locations.filter(
        (entity) => entity.hop <= visibleHop
      ),
    ],
    [visibleHop]
  );

  /* -----------------------------------------------
     VISIBLE RELATIONSHIPS
  ----------------------------------------------- */

  const visibleRelationships = useMemo(
    () =>
      relationships.filter(
        (edge) => edge.hop <= visibleHop
      ),
    [visibleHop]
  );

  /* -----------------------------------------------
     CURRENT HOP DISCOVERIES

     These arrays contain ONLY the entities and
     relationships introduced in the current hop.
  ----------------------------------------------- */

  const newEntities = useMemo(
    () =>
      locations.filter(
        (entity) => entity.hop === visibleHop
      ),
    [visibleHop]
  );

  const newRelationships = useMemo(
    () =>
      relationships.filter(
        (edge) => edge.hop === visibleHop
      ),
    [visibleHop]
  );

  /* -----------------------------------------------
     AUTOMATIC HOP EXPANSION
  ----------------------------------------------- */

  useEffect(() => {
    if (!isPlaying) return;

    if (visibleHop >= MAX_HOP) {
      setIsPlaying(false);
      return;
    }

    const timer = window.setTimeout(() => {
      setVisibleHop((current) => current + 1);
    }, HOP_INTERVAL);

    return () => window.clearTimeout(timer);
  }, [visibleHop, isPlaying]);

  /* -----------------------------------------------
     CONTROLS
  ----------------------------------------------- */

  const handlePlayPause = () => {
    if (visibleHop >= MAX_HOP) {
      setVisibleHop(0);
      setIsPlaying(true);
      return;
    }

    setIsPlaying((previous) => !previous);
  };

  const handleNextHop = () => {
    if (visibleHop >= MAX_HOP) return;

    setIsPlaying(false);
    setVisibleHop((current) => Math.min(current + 1, MAX_HOP));
  };

  const handleReplay = () => {
    setVisibleHop(0);
    setIsPlaying(true);
  };

  /* -----------------------------------------------
     COUNTS
  ----------------------------------------------- */

  const locationCount = visibleEntities.length;
  const relationshipCount = visibleRelationships.length;

  /* -----------------------------------------------
     RENDER
  ----------------------------------------------- */

  return (
    <div className="hop-map-wrap">

      <MapContainer
        center={CENTER}
        zoom={11}
        minZoom={2}
        maxZoom={19}
        zoomControl
        scrollWheelZoom
        className="hop-map"
        style={{
          width: "100%",
          height: "100%",
        }}
      >
        <MapResizeFix />
        <TooltipScaleController />

        <HopCamera
          visibleEntities={visibleEntities}
          visibleHop={visibleHop}
        />

        <TileLayer
          url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
          attribution="Tiles © Esri"
          maxZoom={19}
        />

        <Circle
          center={CENTER}
          radius={RADIUS_METERS}
          pathOptions={{
            color: "#64748b",
            weight: 1.5,
            dashArray: "6 6",
            fillColor: "#64748b",
            fillOpacity: 0.06,
          }}
        />

        {/* RELATIONSHIPS */}

        {visibleRelationships.map((edge) => {
          const source = entityLookup.get(edge.from);
          const target = entityLookup.get(edge.to);

          if (!source || !target) return null;

          return (
            <RelationshipLine
              key={`${edge.from}-${edge.to}`}
              relationship={edge}
              source={source}
              target={target}
            />
          );
        })}

        {/* ENTITY MARKERS */}

        {visibleEntities.map((entity) => (
          <EntityMarker
            key={entity.id}
            entity={entity}
          />
        ))}
      </MapContainer>

      {/* LIVE HOP DISCOVERY REPORT */}

      <HopDiscoveryPanel
        visibleHop={visibleHop}
        isPlaying={isPlaying}
        newEntities={newEntities}
        newRelationships={newRelationships}
        onPlayPause={handlePlayPause}
        onNextHop={handleNextHop}
        onReplay={handleReplay}
      />

      {/* MAP COUNTS */}

      <div className="hop-map-counter">
        <div>
          <span className="counter-dot entity-counter-dot" />
          <strong>{locationCount}</strong>
          <span>Entities</span>
        </div>

        <div>
          <span className="counter-dot relation-counter-dot" />
          <strong>{relationshipCount}</strong>
          <span>Relationships</span>
        </div>
      </div>
    </div>
  );
}