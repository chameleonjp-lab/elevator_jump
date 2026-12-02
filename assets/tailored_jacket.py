"""One jacket shell. The body and both sleeves share their armhole vertices."""
from math import acos, cos, exp, pi, sin, sqrt

import numpy as np


def jacket_shell(bones, torso_weights, compact=False):
    points, faces, skin = [], [], []
    half_sleeve = 8 if compact else 12
    half_body = 16 if compact else 32

    def vertex(point, influences):
        points.append(point)
        skin.append(influences)
        return len(points) - 1

    def stitch(a, b, reverse=False):
        for i in range(len(a)):
            j = (i + 1) % len(a)
            face = (a[i], a[j], b[j], b[i])
            faces.append(face[::-1] if reverse else face)

    def body_skin(point, shoulder=0, arm=0):
        side = 'l' if point[0] > 0 else 'r'
        return ([(name, w * (1 - shoulder - arm)) for name, w in torso_weights(point)]
                + [('Clavicle_' + side, shoulder), ('UpperArm_' + side, arm)])

    def smooth(t):
        t = max(0, min(1, t))
        return t * t * (3 - 2 * t)

    # Front and back run across the chest in opposite directions. They split at
    # each underarm, then meet again at the shoulder to form two closed openings.
    rims = {'l': [[], []], 'r': [[], []]}
    previous = None

    def body_row(y, width, depth, z, opening=0, at_armhole=False, shoulder=0, arm=0):
        nonlocal previous
        halves = []
        for back in (False, True):
            row = []
            for i in range(half_body + 1):
                if back and i in (0, half_body) and opening == 0:
                    row.append(halves[0][half_body - i])
                    continue
                # Trim the ellipse to the front/back edges of the sleeve opening.
                angle = acos(opening / depth) * (2 * i / half_body - 1)
                x = width * sin(angle) / sqrt(1 - (opening / depth) ** 2)
                point = (-x if back else x, y, z + (-1 if back else 1) * depth * cos(angle))
                side_blend = smooth((abs(x) - .082) / (width - .082)) if width > .082 else 0
                row.append(vertex(point, body_skin(point, shoulder * side_blend, arm * side_blend)))
            halves.append(row)
        if previous is not None:
            for lower, upper in zip(previous, halves):
                for i in range(half_body):
                    faces.append((lower[i], lower[i + 1], upper[i + 1], upper[i]))
        if at_armhole:
            for side, i in [('l', -1), ('r', 0)]:
                rims[side][0].append(halves[0][i])
                rims[side][1].append(halves[1][0 if side == 'l' else -1])
        previous = halves
        return halves[0][:-1] + halves[1][:-1]

    for y, width, depth, z in [
        (.835,.175,.151,.010), (.848,.179,.153,.010), (.890,.177,.150,.010),
        (.970,.158,.135,.012), (1.035,.150,.132,.016), (1.115,.157,.143,.016),
        (1.165,.169,.151,.019), (1.187,.174,.154,.020), (1.209,.174,.155,.019),
    ]:
        side_lift = smooth((y - 1.115) / (1.230 - 1.115))
        loop = body_row(y, width, depth, z, shoulder=.19 * side_lift, arm=.18 * side_lift)
        if y == .835:
            faces.append(tuple(reversed(loop)))

    for i in range(half_sleeve + 1):
        a = pi * i / half_sleeve
        t = (1 - cos(a)) / 2  # inner underarm to shoulder crown
        opening = .093 * sin(a) if 0 < i < half_sleeve else 0
        width = .174 + .009 * sin(a) - .029 * t
        body_row(1.230 + .195 * t, width, .155 - .052 * t, .018 + .006 * t,
                 opening, True, .19 + .47 * t, .18 - .10 * t + .10 * sin(a))
    body_row(1.440,.104,.081,.028,shoulder=.32)
    neck = body_row(1.452,.062,.061,.035)
    faces.append(tuple(neck))

    def unit(v):
        return v / np.linalg.norm(v)

    for side, sign in [('l', 1), ('r', -1)]:
        upper_name, fore_name = 'UpperArm_' + side, 'Forearm_' + side
        shoulder, elbow = bones[upper_name]
        _, wrist = bones[fore_name]
        upper, fore = elbow - shoulder, wrist - elbow
        front, back = rims[side]
        rim = front + back[-2:0:-1]
        last = rim
        # Cross sections follow the arm axis through the elbow. Independent
        # radial/depth measurements give the sleeve cap ease and taper the cuff.
        sections = [
            # upper-arm fraction, forearm fraction, bend tangent blend, radii
            (.06,0,0,.098,.090), (.10,0,0,.097,.089), (.15,0,0,.096,.088),
            (.22,0,0,.092,.085), (.27,0,0,.087,.081),
            (.34,0,0,.081,.077), (.40,0,0,.074,.073), (.48,0,0,.069,.070),
            (.57,0,0,.065,.067), (.72,0,.04,.061,.063), (.79,0,.10,.060,.061),
            (.86,0,.20,.058,.059), (.93,0,.34,.056,.057), (1,0,.50,.055,.056),
            (1,.07,.65,.054,.055), (1,.14,.80,.054,.055), (1,.21,.93,.053,.054),
            (1,.28,1,.052,.053),
            (1,.42,1,.050,.052), (1,.66,1,.047,.048), (1,.90,1,.043,.044),
            (1,.94,1,.043,.044), (1,.94,1,.039,.040),
        ]
        for u, f, turn, radius, depth in sections:
            origin = shoulder + u * upper + f * fore
            tangent = unit((1 - turn) * unit(upper) + turn * unit(fore))
            outward = sign * unit(np.array([-tangent[1], tangent[0], 0.0]))
            forward = sign * np.cross(tangent, outward)
            row = []
            for i in range(2 * half_sleeve):
                angle = pi * i / half_sleeve
                high = (1 - cos(angle)) / 2
                # Shallow diagonal folds on the inner bend, tapering out before
                # the sleeve cap and cuff. Leave the outer elbow fuller.
                along = u + f - 1
                elbow_fold = (.0035 * exp(-(along / .25) ** 2)
                              * sin(40 * along + 1.8 * cos(angle))
                              * (.62 + .38 * sin(angle)))
                point = (origin - (radius + elbow_fold) * cos(angle) * outward
                         + (depth + elbow_fold) * sin(angle) * forward)
                # Roll the sleeve head over the shoulder seam and scoop the
                # underside. Blend from the actual sewn edge for the first loops.
                if u <= .4:
                    edge = np.array(points[rim[i]])
                    blend = min(1, u * 3)
                    point = edge + blend * (point - edge)
                    point[1] += .016 * high * (1 - u / .4) * smooth(u / .15)
                    # Keep the lower loops outside the ribcage, with a gently
                    # descending underarm seam extending from the body opening.
                    underarm = np.array(points[rim[0]])
                    lower = origin - radius * outward
                    lower_target = underarm + u * np.array([sign * .11, -.047, 0])
                    point += (lower_target - (underarm + blend * (lower - underarm))) * (1 - high) ** 2

                # Carry the sewn edge's exact chest/clavicle weights into each
                # sleeve, then give the elbow and cuff to the forearm.
                base = 1 - smooth(u / .66)
                rounded = max(0, 1 - u * smooth(u / .21) / .72) ** 2.65
                cap = base + (rounded - base) * high
                forearm = smooth((u + f - .75) / .50)
                influences = [(name, w * cap) for name, w in skin[rim[i]] if name != upper_name]
                upper_weight = 1 - sum(w for _, w in influences) - forearm
                influences.extend([(upper_name, upper_weight), (fore_name, forearm)])
                row.append(vertex(point, influences))
            stitch(last, row, reverse=(side == 'l'))
            last = row

    # At the sleeve head, split the bend over two shorter arcs. A direct
    # chest-to-arm blend loses the radius of the fabric on a high reach.
    for i, influences in enumerate(skin):
        side = 'l' if points[i][0] > 0 else 'r'
        clavicle, arm = 'Clavicle_' + side, 'UpperArm_' + side
        weights = {name: w for name, w in influences if w > 0}
        # The upper half needs roundness, while the underside keeps the
        # flexible armpit fold of the original chest-to-sleeve weights.
        socket, elbow = bones[arm]
        axis = unit(elbow - socket)
        cap_normal = unit(np.array([-axis[1] * (1 if side == 'l' else -1), abs(axis[0]), 0]))
        height = np.dot(np.array(points[i]) - socket, cap_normal)
        shared = min(weights.get(clavicle, 0), weights.get(arm, 0)) * smooth((height + .018) / .067)
        if shared > 0:
            weights[clavicle] -= shared
            weights[arm] -= shared
            weights['SleeveCap_' + side] = 2 * shared
        # This export keeps four influences. Preserve even small arm weights across
        # neighboring rings; combine surplus torso weights on the next joint.
        weights = {name: w for name, w in weights.items() if w > 0}
        for lower, upper in [('Hips', 'Spine'), ('Spine', 'Ribcage'), ('Ribcage', 'Chest')]:
            if len(weights) <= 4:
                break
            if lower in weights:
                weights[upper] = weights.get(upper, 0) + weights.pop(lower)
        skin[i] = list(weights.items())
    return points, faces, skin
