import React from 'react';
import { roomParts } from '../utils/schedule';

/** A room list where known abbreviations show their full name on hover/tap. */
export const RoomText: React.FC<{ room: string; rooms: Record<string, string> }> = ({ room, rooms }) => (
  <>
    {roomParts(room, rooms).map((p, i) => (
      <React.Fragment key={p.code + i}>
        {i > 0 && ', '}
        {p.title ? <abbr title={p.title} className="cursor-help underline decoration-dotted underline-offset-2">{p.code}</abbr> : p.code}
      </React.Fragment>
    ))}
  </>
);
