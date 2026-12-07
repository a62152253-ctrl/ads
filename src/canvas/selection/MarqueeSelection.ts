import type { BaseElement, BoundingBox, Point } from '../core/types';
import { getElementBounds, normalizeRect } from '../geometry/Bounds';
import {
  boxContainsPoint,
  boxesIntersect,
  lineIntersectsBox,
  polygonIntersectsBox,
} from '../geometry/Intersections';
import { getAbsolutePoints } from '../geometry/LinearGeometry';
import { getElementOutlinePolygon, isPointInPolygon } from '../geometry/ShapeGeometry';

export class MarqueeSelection {
  private start: Point | null = null;

  begin(point: Point): BoundingBox {
    this.start = { ...point };
    return { x: point.x, y: point.y, width: 0, height: 0 };
  }

  update(current: Point): BoundingBox | null {
    if (!this.start) return null;
    return normalizeRect(
      this.start.x,
      this.start.y,
      current.x - this.start.x,
      current.y - this.start.y,
    );
  }

  end(): void {
    this.start = null;
  }

  selectIntersecting(elements: BaseElement[], box: BoundingBox): string[] {
    return elements
      .filter((el) => {
        if (el.isDeleted) return false;
        if (!boxesIntersect(getElementBounds(el), box)) return false;

        if (el.points && el.points.length > 0) {
          const pts = getAbsolutePoints(el);
          for (const p of pts) {
            if (boxContainsPoint(box, p)) return true;
          }
          for (let i = 0; i < pts.length - 1; i++) {
            if (lineIntersectsBox(pts[i], pts[i + 1], box)) return true;
          }
          return false;
        }

        const poly = getElementOutlinePolygon(el);
        return polygonIntersectsBox(poly, box);
      })
      .map((el) => el.id);
  }

  selectIntersectingPolygon(elements: BaseElement[], lasso: Point[]): string[] {
    if (lasso.length < 3) return [];
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of lasso) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    const lassoBox: BoundingBox = {
      x: minX,
      y: minY,
      width: maxX - minX,
      height: maxY - minY,
    };

    return elements
      .filter((el) => {
        if (el.isDeleted) return false;
        const b = getElementBounds(el);
        if (!boxesIntersect(b, lassoBox)) return false;

        const center = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
        if (isPointInPolygon(center, lasso)) return true;

        if (el.points && el.points.length > 0) {
          return getAbsolutePoints(el).some((p) => isPointInPolygon(p, lasso));
        }
        const poly = getElementOutlinePolygon(el);
        return poly.some((v) => isPointInPolygon(v, lasso));
      })
      .map((el) => el.id);
  }
}
