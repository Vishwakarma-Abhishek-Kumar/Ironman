"""The armour of his legs, which the sculpted model lacks: plates raised out of a dark undersuit, after the character sheet.
Everything is drawn once for his left leg, on the leg unrolled: across, 0 is the front, .5 the outer side and 1 the back;
upwards, the height on the model as it was sculpted (knee .556, ankle .093). The right leg is its mirror image.
The outlines were traced on the sheet's own front, side and back views, unrolled the same way; legs.png holds its finer shading."""
import math, os
import bpy
import numpy as np
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt
from upper import DARK

step = lambda v, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
# the game shows metal at half strength, so these are nearly the tones of the picture. Silver is lighter where the picture's front is; SLATE and PALE have a silver edge, not a gold one
GLASS, SLATE, STEEL, PLATE, GREY, GOLD, BLUE = [np.array(c) for c in ((.03, .09, .30), (.065, .065, .072), (.50, .49, .49), (.014, .014, .017), (.12, .12, .13), (.46, .325, .185), (.09, .58, 1.))]
WHITE = np.array((.86, .84, .82)); PALE, LIGHT, FACE, WHITE = WHITE * .60, WHITE * .74, WHITE * .70, WHITE * .56; KNEE = LIGHT * .9
SPAN = .21  # metres from the front of a leg round to its back, on average
TOP, FOOT = 1.01, .085
flip = lambda line: [(-p[0], *p[1:]) for p in line]
both = lambda line, *rest: [(line, *rest), (flip(line), *rest[:2], *[[flip(c) for c in r] for r in rest[2:]])]

def small(plates):  # the knee guard, as large as the picture's
    at = lambda q: (.135 + (q[0] - .135) * .82, .572 + (q[1] - .572) * .84, *q[2:]); return [([at(q) for q in line], paint, up, *[[[at(q) for q in ridge] for ridge in m] for m in more]) for line, paint, up, *more in plates]


# outline (a third number: how far that corner stands out), finish, how far it stands out, ridges. A height of 0 is paint alone; a plate that ends at 1 goes on round the back
fan = lambda line, up, hub, *to: [[(*line[i], up), hub] for i in to]  # ridges from some corners of an outline to a point within it
CALF = [(.445, .385), (.50, .425), (.60, .448), (.74, .468), (.85, .468), (.905, .445), (.925, .41), (.88, .368), (.75, .333), (.635, .312), (.55, .325), (.475, .353)]
JOINT = [(.545 + .085 * math.cos(t), .133 + .0205 * math.sin(t)) for t in np.arange(0, 6.2, math.pi / 5)]
LEG = [
    ([(.045, .945), (.085, .965), (.135, 1.004), (.245, 1.006), (.295, .972), (.275, .93), (.232, .872), (.115, .815), (.040, .820), (.022, .89)], LIGHT, .012, [[(.245, 1.006, .012), (.165, .945, .020), (.110, .870, .020), (.115, .815, .012)], [(.275, .93, .012), (.165, .945, .020)], [(.045, .945, .012), (.110, .870, .020), (.040, .820, .012)]]),  # the long plate on the thigh
    ([(.50, 1.0), (.565, .985), (.610, .945), (.622, .885), (.575, .822), (.515, .780), (.43, .745), (.355, .762), (.318, .81), (.335, .87), (.37, .93), (.425, .975)], WHITE * .84, .012, [[(.50, 1.0, .012), (.485, .90, .020), (.43, .815, .019), (.43, .745, .012)], [(.622, .885, .012), (.485, .90, .020), (.335, .87, .012)], [(.515, .780, .012), (.43, .815, .019), (.318, .81, .012)]]),  # the shield beside it
    ([(.655, 1.0), (.76, .985), (.78, .962), (.665, .955)], GOLD, .010),
    ([(.010, .817), (.112, .816), (.105, .745), (.15, .717), (.215, .712), (.205, .703), (-.005, .705), (.012, .74)], GOLD, .010), ([(.036, .810), (.088, .810), (.080, .738), (.068, .716), (.036, .716), (.040, .742)], LIGHT, 0), ([(-.085, .772), (-.004, .792), (.000, .738), (-.022, .708), (-.050, .712)], LIGHT, .009),
    # the black armour, a segment for every field between the picture's gaps
    ([(.33, .985), (.395, .985), (.33, .925), (.285, .90), (.29, .935), (.335, .965)], PLATE, .006), ([(-.075, .862), (-.004, .866), (-.004, .800), (-.075, .785), (-.12, .822)], PLATE, .006), ([(-.135, .835), (-.175, .787), (-.255, .762), (-.29, .79), (-.27, .835), (-.20, .850)], PLATE, .005),
    ([(-.15, .795), (-.098, .772), (-.062, .704), (-.065, .678), (-.13, .636), (-.28, .642), (-.355, .69), (-.295, .748)], PLATE, .007),
    ([(.126, .812), (.255, .862), (.280, .862), (.267, .805), (.318, .752), (.295, .708), (.225, .718), (.16, .724), (.118, .748)], PLATE, .007), ([(.335, .748), (.43, .735), (.53, .764), (.557, .74), (.542, .685), (.43, .678), (.315, .706)], PLATE, .007),
    ([(.615, .805), (.668, .87), (.675, .928), (.77, .888), (.782, .855), (.74, .792), (.63, .766), (.572, .776)], PLATE, .007), ([(.582, .757), (.63, .755), (.728, .778), (.742, .72), (.69, .696), (.635, .712), (.565, .69)], PLATE, .007),
    ([(.80, .862), (.892, .886), (.894, .835), (.765, .765), (.757, .785)], PLATE, .007), ([(.752, .752), (.885, .818), (.892, .73), (.85, .705), (.765, .706)], PLATE, .006), ([(.80, .895), (.90, .892), (1, .872), (1, 1.004), (.80, 1.002), (.69, .945)], PLATE, .005, []), ([(-.82, .872), (-1, .872), (-1, 1.004), (-.86, 1.002), (-.78, .94)], PLATE, .005, []), *both([(.915, .872), (1, .864), (1, .792), (.905, .785)], PLATE, .006), *both([(.905, .777), (1, .783), (1, .710), (.93, .706), (.906, .73)], PLATE, .006),
    ([(-.79, .842), (-.89, .862), (-.888, .712), (-.765, .706), (-.76, .78)], PLATE, .006),
    ([(-1, .700), (-.80, .693), (-.70, .652), (-.80, .650), (-1, .670)], PLATE, .009), *[(q, PLATE, .007) for z in (.638, .608, .578) for q in ([(.79, z + .020), (1, z + .024), (1, z), (.80, z - .003)], [(-.79, z + .020), (-1, z + .024), (-1, z), (-.80, z - .003)])], *both([(.80, .567), (1, .570), (1, .520), (.93, .512), (.82, .548)], PLATE, .007),
    ([(.525, .600), (.56, .614), (.755, .640), (.765, .572), (.70, .560), (.54, .563)], PLATE, .007), 
    ([(.345, .354), (.44, .362), (.50, .333), (.605, .305), (.622, .25), (.585, .205), (.50, .176), (.385, .204), (.365, .27)], PLATE, .007), ([(.330, .352), (.350, .27), (.370, .206), (.20, .200), (.125, .215), (.135, .29), (.20, .345)], PLATE, .006), ([(-.105, .285), (-.16, .345), (-.30, .385), (-.345, .31), (-.32, .24), (-.35, .180), (-.12, .205)], PLATE, .006), ([(-.315, .383), (-.40, .372), (-.52, .316), (-.61, .300), (-.622, .25), (-.585, .205), (-.365, .178), (-.335, .24), (-.360, .31)], PLATE, .007),
    *both([(.652, .302), (.75, .322), (.885, .355), (.885, .285), (.76, .262), (.648, .265)], PLATE, .007), *both([(.648, .258), (.76, .254), (.885, .277), (.87, .205), (.70, .205), (.640, .215)], PLATE, .006), *both([(.905, .335), (1, .325), (1, .268), (.91, .262)], PLATE, .008), *both([(.90, .254), (1, .260), (1, .222), (.895, .218)], PLATE, .006),
    ([(-.045, .672), (-.015, .690), (.035, .699), (.19, .703), (.215, .672), (.13, .662), (-.03, .660)], SLATE, .010),
    ([(.225, .698), (.30, .690), (.41, .668), (.53, .669), (.635, .698), (.69, .688), (.80, .694), (1, .700), (1, .670), (.80, .672), (.72, .664), (.63, .627), (.51, .617), (.43, .645), (.31, .672), (.230, .674)], PLATE, .010), ([(.625 + .018 * math.cos(t), .652 + .0045 * math.sin(t)) for t in np.arange(0, 6, 1.05)], GOLD, 0),
    *small([
    ([(-.045, .628, .018), (.235, .650, .018), (.375, .606, .006), (.350, .560, .005), (.225, .498, .012), (.065, .490, .013), (-.055, .530, .010), (-.165, .562, .003), (-.150, .586, .005)], KNEE, .014,
     [[(-.045, .628, .018), (.035, .583, .036), (.200, .589, .036), (.235, .650, .018)], [(.200, .589, .036), (.225, .498, .012)], [(.035, .583, .036), (.065, .490, .013)], [(-.165, .562, .003), (.035, .583, .036)], [(.350, .560, .005), (.200, .589, .036)]]),  # the knee
    ([(.232, .628), (.325, .600), (.305, .568), (.226, .520), (.203, .589)], FACE, 0), ([(.076, .507), (.215, .514), (.200, .586), (.036, .580)], LIGHT * .82, 0),
    ([(-.045, .628), (.235, .650), (.216, .575), (.040, .568)], GOLD, 0), ([(-.004, .622), (.196, .638), (.178, .602), (.058, .597)], PLATE, 0), ([(.290, .594), (.318, .602), (.338, .592), (.322, .580), (.296, .582)], SLATE, 0),
    ]),
    ([(-.30, .490), (-.10, .450), (.05, .448), (.12, .462), (.22, .496), (.235, .478), (.19, .455), (.11, .432), (.06, .422), (-.02, .422), (-.09, .434), (-.24, .468)], GOLD, .007),
    ([(-.035, .417), (.02, .413), (.11, .417), (.17, .433), (.165, .402), (.115, .383), (.05, .380), (-.015, .397)], SLATE, .009),
    ([(-.085, .362), (-.03, .372), (.05, .366), (.12, .369), (.185, .392), (.180, .362), (.130, .312), (.115, .298), (-.005, .298), (-.045, .320)], GLASS, .009),
    *both(CALF, PLATE, .008, fan(CALF, .008, (.64, .395, .0125), 1, 3, 6, 10) + [[(.64, .395, .0125), (.72, .360, .0120), (*CALF[8], .008)], [(*CALF[6], .008), (.72, .360, .0120)]]),
    ([(-.66, .505), (-.50, .505), (-.35, .497), (-.21, .474), (-.10, .438), (-.050, .418), (-.030, .394), (.03, .376), (.06, .368), (.11, .372), (.175, .398), (.185, .388), (.115, .355), (.0, .355), (-.06, .368), (-.11, .374), (-.21, .392), (-.35, .428), (-.52, .442), (-.66, .462), (-.72, .485)], LIGHT, .010,
     [[(-.66, .505, .010), (-.50, .470, .016), (-.33, .460, .016), (-.12, .405, .013), (.0, .355, .010)], [(-.35, .497, .010), (-.33, .460, .016), (-.35, .428, .010)], [(-.21, .474, .010), (-.12, .405, .013), (-.21, .392, .010)]]),  # the greave, two wings
    ([(.200, .410), (.205, .455), (.26, .490), (.38, .510), (.50, .522), (.65, .535), (.78, .540), (.865, .522), (.905, .487), (.85, .472), (.75, .478), (.65, .468), (.55, .450), (.47, .425), (.43, .402), (.30, .396), (.23, .398)], FACE, .011,
     [[(.30, .396, .011), (.30, .450, .018), (.45, .480, .019), (.62, .505, .018), (.80, .508, .016), (.905, .487, .011)], [(.26, .490, .011), (.30, .450, .018), (.200, .410, .011)], [(.38, .510, .011), (.45, .480, .019), (.47, .425, .011)], [(.65, .535, .011), (.62, .505, .018), (.65, .468, .011)]]),
    ([(.545, .497), (.70, .524), (.706, .517), (.56, .488)], SLATE, 0),
    ([(.80, .543), (.88, .530), (.94, .506), (.985, .470), (.945, .462), (.915, .488), (.872, .526)], GOLD, .010), ([(-.67, .510), (-.75, .512), (-.84, .500), (-.88, .462), (-.80, .458), (-.735, .478)], GOLD, .010), *both([(.945, .505), (1, .508), (1, .450), (.925, .452)], PLATE, .008),
    *both([(.875, .440), (.90, .444), (1, .444), (1, .402), (.935, .402)], STEEL, .011), *both([(.900, .458), (.868, .440), (.925, .398), (.925, .378), (.880, .392), (.862, .43), (.875, .456)], SLATE, .009),
    *both([(.935, .395), (1, .397), (1, .334), (.955, .334), (.925, .352)], GLASS, .010),
    ([(-.008, .292), (.118, .292), (.105, .270), (.075, .262), (.030, .262), (.005, .270)], SLATE, .008), ([(-.045, .290), (-.018, .292), (.0, .264), (.03, .256), (.075, .256), (.11, .264), (.128, .292), (.150, .290), (.140, .24), (.130, .212), (-.050, .212), (-.045, .25)], STEEL, .007), ([(-.055, .207), (.135, .207), (.130, .188), (-.05, .188)], GOLD, .007),
    ([(-.44, .150, .010), (-.32, .160, .010), (-.17, .194, .009), (-.11, .180, .008), (.06, .180, .008), (.12, .203, .009), (.27, .180, .010), (.44, .156, .010), (.46, .130, .016), (.41, .106, .021), (.29, .110, .025), (.15, .130, .027), (0, .134, .027), (-.12, .130, .027), (-.26, .110, .025), (-.40, .104, .021), (-.46, .125, .016)], WHITE, .014,
     [[(-.17, .194, .009), (-.12, .130, .027)], [(.12, .203, .009), (.15, .130, .027)], [(.27, .180, .010), (.36, .145, .021), (.41, .106, .021)], [(-.32, .160, .010), (-.35, .135, .021), (-.40, .104, .021)]]),  # the guard round the ankle
    ([(-.10, .178), (.05, .178), (.045, .166), (-.09, .166)], GOLD, 0),
    *both([(.64, .146, .010), (.72, .168, .009), (.82, .195, .009), (1, .195, .009), (1, .138, .025), (.86, .136, .025), (.76, .112, .024), (.67, .106, .021), (.625, .125, .015)], WHITE, .014, [[(.82, .195, .009), (.86, .136, .025)]]),
    *both([(.90, .197), (1, .199), (1, .214), (.925, .211)], GOLD, .008),
    *both(JOINT, np.array((.20, .23, .27)), .018, fan(JOINT, .018, (.545, .133, .023), *range(10))),
]
LIGHTS = [('soft', [(.585, .952), (.612, .940), (.622, .885), (.578, .826), (.556, .838), (.590, .888)]), ('soft', [(.322, .862), (.345, .868), (.338, .808), (.352, .770), (.322, .805)]), [(-.004, .358), (.137, .359), (.110, .302), (.022, .302)], *[way([(.948, .388), (1, .389), (1, .341), (.962, .341)]) for way in (list, flip)]]
# fine seams scored into the black armour
SEAMS = [[(-.95, .985), (-.95, .71)], [(.95, .985), (.95, .71)], [(.905, .745), (1, .745)], [(.905, .825), (1, .825)], [(-.89, .785), (-.76, .785)], [(-.89, .745), (-.76, .745)], [(.60, .40), (.66, .418), (.63, .445)], [(-.02, .845), (-.10, .83)], [(.62, .85), (.70, .82), (.70, .79)], [(-.44, .70), (-.735, .70)],
    [(.70, .95), (.82, .935), (.88, .985)], [(.82, .935), (.86, .885)], [(-.78, .93), (-.90, .925), (-.95, .87)], [(-.90, .925), (-.88, .985)], [(-.18, .955), (-.09, .945), (-.05, 1.0)], [(-.09, .945), (-.07, .91)], [(.375, .33), (.48, .30), (.60, .29)], [(.48, .30), (.49, .18)], [(.14, .27), (.35, .255)], [(.25, .35), (.24, .20)], [(-.12, .27), (-.33, .285)], [(-.22, .36), (-.21, .19)],
    [(-.34, .30), (-.46, .285), (-.61, .28)], [(-.46, .285), (-.47, .18)], [(.53, .635), (.60, .650), (.72, .678)], [(.55, .59), (.66, .60), (.66, .56)], [(-.36, .60), (-.50, .59), (-.72, .60)], [(-.50, .59), (-.52, .54)], [(-.30, .70), (-.22, .72), (-.09, .70)], [(-.22, .72), (-.21, .765)], [(-.38, .69), (-.52, .68)], [(.36, .72), (.45, .71), (.54, .725)], [(.13, .77), (.20, .765), (.27, .79)], [(.82, .81), (.83, .71)], [(-.30, .83), (-.20, .85), (-.10, .87)],
    [(-.30, .665), (-.88, .675)], [(.64, .72), (.72, .735)], [(.93, .515), (.93, .565)], [(-.93, .515), (-.93, .565)]]
# the boot, unrolled the same way about its length: across, 0 is the top and .6 where the sole begins; upwards, from heel to toe in metres
BOOT = [
    ([(-.15, .132), (.15, .132), (.17, .06), (.11, .035), (-.11, .035), (-.17, .06)], PLATE, .007, [[(-.15, .132, .007), (-.10, .08, .010), (-.11, .035, .007)], [(.15, .132, .007), (.10, .08, .010), (.11, .035, .007)]]), ([(-.09, .122), (.09, .122), (.08, .085), (-.08, .085)], GREY, 0),
    *both([(.21, .122), (.25, .068), (.30, .035), (.47, .010), (.52, .045), (.53, .085), (.43, .110)], PLATE, .005),
    *both([(.505, .180), (.575, .185), (.585, .10), (.53, .085), (.505, .105)], PLATE, .004),
    ([(-.20, .142), (0, .139), (.20, .142), (.33, .118), (.46, .106), (.48, .125), (.44, .175), (.36, .212), (.20, .214), (-.20, .214), (-.36, .212), (-.44, .175), (-.48, .125), (-.46, .106), (-.33, .118)], WHITE, .008, [[(-.20, .142, .008), (-.22, .175, .012), (-.20, .214, .008)], [(.20, .142, .008), (.22, .175, .012), (.20, .214, .008)], [(-.48, .125, .008), (-.22, .175, .012)], [(.48, .125, .008), (.22, .175, .012)]]),
    *both([(.33, .118), (.46, .106), (.478, .120), (.37, .130)], GOLD, 0), *both([(.15, .213), (.25, .213), (.235, .200)], GOLD, 0),
    ([(-.50, .188), (-.38, .217), (-.20, .219), (.20, .219), (.38, .217), (.50, .188), (.57, .203), (.52, .227), (.25, .2325), (-.25, .2325), (-.52, .227), (-.57, .203)], PLATE, .005),
    *both([(.19, .030), (.26, .028), (.36, .004), (.35, -.028), (.22, -.034), (.10, .018)], PLATE, .005), *both([(.31, .030), (.41, .012), (.47, .004), (.50, -.014), (.44, -.016), (.37, .002)], SLATE * .6, .004),
    ([(-.17, -.050), (.17, -.050), (.30, -.044), (.50, -.018), (.57, -.026), (.57, -.060), (.50, -.070), (.36, -.0775), (.18, -.0829), (-.18, -.0829), (-.36, -.0775), (-.50, -.070), (-.57, -.060), (-.57, -.026), (-.50, -.018), (-.30, -.044)], PALE, .006,
     [[(-.17, -.050, .006), (-.15, -.066, .012), (-.18, -.0829, .006)], [(.17, -.050, .006), (.15, -.066, .012), (.18, -.0829, .006)], [(-.15, -.066, .012), (.15, -.066, .012)], [(.50, -.018, .006), (.42, -.050, .010), (.50, -.070, .006)], [(-.50, -.018, .006), (-.42, -.050, .010), (-.50, -.070, .006)]]),
    *both([(.17, -.050), (.30, -.044), (.50, -.018), (.57, -.026), (.54, -.034), (.49, -.027), (.30, -.050), (.19, -.055)], GOLD, 0),
]
ahead = lambda z: z if z < .15 else .15 + (z - .15) * 1.215
BOOT = [([(q[0], ahead(q[1]), *q[2:]) for q in line], paint, up, *[[[(q[0], ahead(q[1]), *q[2:]) for q in ridge] for ridge in m] for m in more]) for line, paint, up, *more in BOOT]
# the sole: across, round it from the toe to the heel; upwards, its height
SOLE = [([(-.215, .022), (-.13, .031), (.13, .031), (.215, .022), (.17, .006), (-.17, .006)], SLATE * .9, .004), *both([(.240, .022), (.365, .022), (.385, .004), (.200, .004)], PLATE, .004), *both([(.395, .018), (.42, .026), (.515, .028), (.545, .018), (.508, .004), (.40, .004)], PLATE, .005),
        *both([(.60, .012), (.65, .034), (.78, .046), (1, .046), (1, .006), (.62, .006)], PLATE, .005)]
# hips and crotch, one piece: across, from the middle outwards; upwards, its height in front, and on under him and up behind
COD = PLATE * 1.  # smooth, without the grooves
PELVIS = [([(-.20, 1.022), (.20, 1.022), (.29, .965), (.27, .885), (.185, .825), (.165, .745), (.19, .690), (-.19, .690), (-.165, .745), (-.185, .825), (-.27, .885), (-.29, .965)], COD, .008, []),
          *both([(.225, 1.022), (.41, 1.022), (.400, .995), (.315, .960)], PLATE, .006), *both([(.435, 1.022), (.63, 1.022), (.600, .985), (.330, .905), (.322, .945), (.420, .990)], PLATE, .006, []), *both([(.655, 1.022), (.79, 1.022), (.79, .975), (.625, .982)], PLATE, .006),
          *both([(.610, .972), (.71, .966), (.71, .908), (.400, .850), (.295, .872), (.325, .892)], PLATE, .006, []), *both([(.71, .895), (.71, .862), (.56, .846), (.400, .812), (.220, .775), (.215, .818), (.285, .860), (.400, .839)], PLATE, .005, []),
          ([(-.19, .678), (.19, .678), (.26, .620), (.33, .555), (.33, .505), (-.33, .505), (-.33, .555), (-.26, .620)], COD, .005, [])]
# the belt: across, round the waist; upwards, its height before it hangs down to the buckle
BELT = [*both([(.200, 1.054), (.245, 1.100), (.40, 1.106), (.575, 1.106), (.550, 1.052), (.36, 1.050)], LIGHT * .9, .008, [[(.245, 1.100, .008), (.34, 1.070, .015), (.200, 1.054, .008)], [(.34, 1.070, .015), (.50, 1.086, .015), (.575, 1.106, .008)], [(.50, 1.086, .015), (.550, 1.052, .008)]]), *both([(.43, 1.052), (.550, 1.052), (.570, 1.095), (.505, 1.084)], GOLD, 0),
        *both([(.568, 1.052), (.595, 1.106), (.755, 1.106), (.728, 1.072), (.745, 1.052)], LIGHT * .9, .008, [[(.595, 1.106, .008), (.64, 1.074, .015), (.568, 1.052, .008)], [(.64, 1.074, .015), (.728, 1.072, .010)]]), *both([(.568, 1.052), (.745, 1.052), (.728, 1.069), (.64, 1.071)], GOLD, 0),
        *both([(.140, 1.088), (.170, 1.099), (.212, 1.088), (.190, 1.058), (.160, 1.052), (.135, 1.066)], SLATE, .009), *both([(.103, 1.099), (.138, 1.100), (.158, 1.082), (.130, 1.060), (.112, 1.068)], GOLD, .013),
        ([(-.092, 1.104), (-.052, 1.088), (.052, 1.088), (.092, 1.104), (.050, 1.034), (-.050, 1.034)], LIGHT * .95, .017, [[(-.052, 1.088, .017), (-.030, 1.066, .023), (-.050, 1.034, .017)], [(.052, 1.088, .017), (.030, 1.066, .023), (.050, 1.034, .017)], [(-.030, 1.066, .023), (.030, 1.066, .023)]]), *both([(.098, 1.096), (.122, 1.076), (.074, 1.029), (.055, 1.032)], WHITE, .021),
        *both([(.91, 1.080), (.82, 1.108), (.740, 1.076), (.765, 1.054), (.87, 1.041)], WHITE, .014, [[(.82, 1.108, .014), (.83, 1.072, .019), (.87, 1.041, .014)], [(.740, 1.076, .014), (.83, 1.072, .019)]]), *both([(1, 1.098), (.925, 1.098), (.957, 1.034), (1, 1.032)], FACE, .015), *both([(.920, 1.094), (.885, 1.082), (.935, 1.028), (.952, 1.031)], WHITE, .018)]
sag = lambda a: np.interp(np.abs(a), [0, .05, .20, .50, .80, .95, 1], [.070, .067, .044, .010, .010, .036, .040])  # how far the belt hangs


def inside(a, z, outline, span):
    """Metres to the edge of the outline, more than 0 within it."""
    x, y = a * span, z; p = [(q[0] * span * (1.3 if abs(q[0]) == 1 else 1), q[1]) for q in outline]
    far = np.full(x.shape, 9.); hit = np.zeros(x.shape, bool)
    for (x0, y0), (x1, y1) in zip(p, p[1:] + p[:1]):
        dx, dy = x1 - x0, y1 - y0; t = np.clip(((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy), 0, 1)
        far = np.minimum(far, np.hypot(x - x0 - t * dx, y - y0 - t * dy))
        if dy: hit ^= ((y0 > y) != (y1 > y)) & (x < x0 + (y - y0) / dy * dx)
    return np.where(hit, far, -far)


def facet(plate, span):
    """A black plate without ridges of its own gets a few, from its corners to a point near its middle."""
    line, paint, up, *more = plate; u, v = [q[0] for q in line], [q[1] for q in line]
    if paint is not PLATE or not up or more or 1 in map(abs, u): return plate
    a, z = np.meshgrid(np.linspace(min(u), max(u), 25), np.linspace(min(v), max(v), 25)); d = inside(a, z, line, span); k = d.argmax()
    if d.flat[k] < .011: return plate
    hub = (float(a.flat[k]) * .7 + .3 * float(np.mean(u)), float(z.flat[k]) * .7 + .3 * float(np.mean(v))); hub = hub if inside(*map(np.array, hub), line, span) > .010 else (float(a.flat[k]), float(z.flat[k])); t = np.linspace(.05, 1, 12); ridges = []; last = -2
    for i, q in enumerate(line):
        clear = (inside(q[0] + (hub[0] - q[0]) * t, q[1] + (hub[1] - q[1]) * t, line, span) > .0008).all()
        if clear and i - last > 1 and len(ridges) < 4: ridges.append([(q[0], q[1], up), (*hub, up + .0035)]); last = i
    return (line, paint, up, ridges) if len(ridges) > 1 else plate


def tones(a, z, line, ridges, span, much):
    """Every facet between two ridges has a tone of its own."""
    spots = {}; key = lambda q: spots.setdefault((round(q[0], 4), round(q[1], 4)), len(spots)); n = len(line); edges = [(key(p), key(q)) for p, q in zip(line, line[1:] + line[:1])] + [(key(p), key(q)) for ridge in ridges for p, q in zip(ridge, ridge[1:])]
    got, wires, faces, _, by, _ = delaunay_2d_cdt([Vector((q[0] * span, q[1])) for q in spots], edges, [], 1, 1e-6); group = list(range(len(faces))); find = lambda k: k if group[k] == k else find(group[k]); beside = {}
    drawn = {tuple(sorted(e)) for e, b in zip(wires, by) if b}
    for k, f in enumerate(faces):
        for e in zip(f, [*f[1:], f[0]]): beside.setdefault(tuple(sorted(e)), []).append(k)
    for e, k in beside.items():
        if len(k) == 2 and e not in drawn: group[find(k[0])] = find(k[1])
    mid = np.mean([[q[0], q[1]] for q in got], 0); roots = {find(k) for k in range(len(faces))}; spot = {g: np.mean([[got[i][0], got[i][1]] for k, f in enumerate(faces) if find(k) == g for i in f], 0) - mid for g in roots}; out = np.ones(a.shape)
    for i, g in enumerate(sorted(roots, key=lambda g: math.atan2(*spot[g]))):  # neighbours differ
        for f in [f for k, f in enumerate(faces) if find(k) == g]:
            hit = np.ones(a.shape, bool); c = [got[i] for i in f]; way = np.sign(sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(c, c[1:] + c[:1])))
            for p, q in zip(c, c[1:] + c[:1]): hit &= ((q[0] - p[0]) * (z - p[1]) - (q[1] - p[1]) * (a * span - p[0])) * way >= -1e-7
            out[hit] = 1 + much * (.9, -.8, .35, -.35, 1., -.6, .1)[i % 7]
    return out


LEG, BOOT = [facet(p, SPAN) for p in LEG], [facet(p, .15) for p in BOOT]


def near(a, z, line, span):
    """Metres to a line of points."""
    far = np.full(a.shape, 9.)
    for p, q in zip(line, line[1:]):
        dx, dy = (q[0] - p[0]) * span, q[1] - p[1]; t = np.clip(((a - p[0]) * span * dx + (z - p[1]) * dy) / (dx * dx + dy * dy), 0, 1)
        far = np.minimum(far, np.hypot((a - p[0]) * span - t * dx, z - p[1] - t * dy))
    return far


def draw(a, z, plates, lights=(), span=SPAN, seams=(), art=None):
    """Colour, fine relief, metal, roughness and light, for a grid of points a, z. The plates' own height is in their mesh."""
    art = np.zeros(a.shape) if art is None else art; grain = .5 + .5 * np.sin(z * 1500) * np.sin(a * span * 1500)
    color = DARK * .05 * (np.exp(.3 * art) * (.94 + .12 * grain))[..., None]; high = np.zeros(a.shape); metal = np.ones(a.shape); rough = np.full(a.shape, .97); glow = np.zeros(a.shape)
    def patch(line, more):  # only the part of the picture a line can reach
        u, v = [p[0] for p in line], [p[1] for p in line]; lo, hi = min(u), max(u)
        i, j = np.flatnonzero((z[:, 0] > min(v) - more) & (z[:, 0] < max(v) + more)), np.flatnonzero((a[0] > lo - more / span) & (a[0] < hi + more / span)); return np.s_[i[0]:i[-1] + 1, j[0]:j[-1] + 1] if len(i) and len(j) else np.s_[:0, :0]
    black = np.zeros(a.shape); brush = .035 * (np.sin(a * span * 95 + z * 60) + .5 * np.sin(z * 210 - a * span * 130))
    for outline, paint, up, *more in plates:
        s = patch(outline, .008); d = inside(a[s], z[s], outline, span); on = step(d, -.0018, -.0008)[..., None]; dark = paint is PLATE or paint.max() < .18; cool = dark or paint is SLATE or paint is PALE or paint is GLASS or .2 < paint[0] < .4 < paint[2]
        wide = min(.0007 if dark else .0013 if cool else .0066, max(d.max(initial=0), 0) * (.3 if cool else .36)); edge = (1 - step(d, wide, wide + .0006)) * (up > 0 and paint is not GOLD); gap = step(d, -.006, -.0015) * (up > 0)
        shine = .06 * np.sin(a[s] * 900 * span + 40 * z[s]) * np.sin(z[s] * 310); rim = (GREY if dark else STEEL if cool else GOLD * (.80 + .45 * (d < wide * .5))[..., None]) * (1 + shine + .15 * art[s])[..., None]
        bright = np.exp(-((d - wide - .0010) / .0005) ** 2) * (.25 if up > 0 and not cool else 0)  # light caught inside the rim
        c = paint * (np.exp((.20 if dark else .12) * np.clip(art[s], -.8, .45)) * (1 - bright) * (.84 + .16 * step(d, .002, .020)) * (1 + brush[s]))[..., None] + (np.exp(-((d - .0006) / .0009) ** 2) * (.12 if dark else 0))[..., None]; c = c * (1 - edge[..., None]) + rim * edge[..., None]
        worn = np.max([np.exp(-(near(a[s], z[s], q, span) / .0007) ** 2) for q in more[0]] + [0 * d], 0) if more and more[0] else 0 * d; c = c * (tones(a[s], z[s], outline, more[0], span, .42 if dark else .15) if more and more[0] else np.ones(d.shape))[..., None]; c = c * (1 + (.7 if dark else .25) * worn)[..., None]
        color[s] = (color[s] * (1 - .65 * gap[..., None])) * (1 - on) + c * on; o = on[..., 0]
        panel = np.exp(-((d - .0085) / .0007) ** 2) * (paint is PLATE and up > 0 and d.max(initial=0) > .0155); c = 0; color[s] = color[s] * (1 - .6 * panel + 1.0 * np.exp(-((d - .0101) / .0005) ** 2) * (panel.max(initial=0) > 0))[..., None]; black[s] = black[s] * (1 - o) + o * dark
        high[s] = high[s] * (1 - o) - .0004 * bright * o * 4 - .0007 * panel + (0 if cool else .0011) * edge * o * np.clip(1 - np.abs(d / wide - .5) * 2, 0, 1); metal[s] = metal[s] * (1 - o) + (1 if dark else .95) * o
        rough[s] = rough[s] * (1 - o) + ((.42 if dark else .30 if paint is GOLD else .36) - .06 * edge + .04 * np.abs(brush[s]) / .035 * .5 + .05 * np.clip(-art[s], 0, 1)) * o; glow[s] = glow[s] * (1 - o) + (.07 * o * (1 - edge) if paint is GLASS else 0)
    for line in seams:  # grooves, in the black alone
        s = patch(line, .008); d = near(a[s], z[s], line, span); on = black[s]; groove = (1 - step(d, .0005, .0014)) * on; lip = np.exp(-((d - .0021) / .0006) ** 2) * on
        color[s] = color[s] * (1 - .8 * groove + 1.3 * lip)[..., None]; high[s] -= .0009 * groove
    for line in lights:
        if line[0] == 'soft':  # a wash of blue over the silver
            s = patch(line[1], .012); d = inside(a[s], z[s], line[1], span); on = step(d, -.006, .006) * (1 - black[s]) * .85; color[s] = color[s] * (1 - on[..., None]) + np.array((.05, .22, .75)) * on[..., None]; glow[s] = np.maximum(glow[s], .30 * on ** 2); continue
        s = patch(line, .008); d = inside(a[s], z[s], line, span); rim = step(d, -.0026, -.0016); lit = step(d, -.0012, .0022); core = step(d, .0015, .0095) ** 1.4; spill = .10 * np.exp(-np.maximum(-d, 0) / .003)
        color[s] = color[s] * (1 - rim[..., None]) + GLASS * rim[..., None]; color[s] = color[s] * (1 - lit[..., None]) + (np.array((.02, .10, .45)) + np.array((.45, .62, .40)) * core[..., None]) * lit[..., None]; glow[s] = np.maximum(glow[s], np.maximum(spill, lit * (.20 + .72 * core))); metal[s] = metal[s] * (1 - lit)
    return color, high, metal, rough, glow


# where each part lies in the one picture they share: across from u0 to u1, upwards from v0 to v1 over z0 to z1
AREAS = {'leg': (LEG, LIGHTS, SPAN, (0, .70), (0, 1), (FOOT, TOP)), 'boot': (BOOT, [], .15, (.71, 1), (0, .36), (-.10, .255)), 'sole': (SOLE, [], .40, (.71, 1), (.37, .47), (0, .072)),
         'belt': (BELT, [[(1, 1.073), (.988, 1.071), (.990, 1.054), (1, 1.052)]], .42, (.71, 1), (.48, .58), (1.015, 1.11)), 'plain': ([], [], .1, (.71, 1), (.96, 1), (0, 1)), 'pelvis': (PELVIS, [], .16, (.71, 1), (.59, .95), (.48, 1.07))}


FOLD = {'boot', 'sole', 'belt', 'pelvis'}  # both halves share one picture, twice as fine


def sheet(size=2048):
    out = np.zeros((size, size, 3)); out[:] = DARK; high, metal, rough, glow = np.zeros((size, size)), np.zeros((size, size)), np.full((size, size), .7), np.zeros((size, size))
    im = bpy.data.images.load(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'legs.png')); im.colorspace_settings.name = 'Non-Color'; fine = np.empty(im.size[0] * im.size[1] * 4, 'f'); im.pixels.foreach_get(fine); fine = (fine.reshape(im.size[1], im.size[0], 4)[..., 0] - .5) / .45
    for name, (plates, lights, span, (u0, u1), (v0, v1), (z0, z1)) in AREAS.items():
        i = slice(int(v0 * size), int(v1 * size)); j = slice(int(u0 * size), int(u1 * size)); n, m = i.stop - i.start, j.stop - j.start; art = None
        if name == 'leg':
            y, x = np.linspace(0, im.size[1] - 1.01, n), np.linspace(0, im.size[0] - 1.01, m); q, k = y.astype(int), x.astype(int); fy, fx = (y - q)[:, None], (x - k)[None]
            art = (fine[q][:, k] * (1 - fx) + fine[q][:, k + 1] * fx) * (1 - fy) + (fine[q + 1][:, k] * (1 - fx) + fine[q + 1][:, k + 1] * fx) * fy
        a, z = np.meshgrid(np.linspace(0 if name in FOLD else -1, 1, m), np.linspace(z0, z1, n)); c, h, me, r, g = draw(a, z, plates, lights, span, SEAMS if name == 'leg' else [], art)
        if name == 'sole':  # rubber, with a bright line along its upper edge
            lip = np.exp(-((z - np.interp((round_(a) + .084) / LONG, *BRIM) * .93 + .0025) / .0009) ** 2); c = c * (1 - lip[..., None]) + WHITE * .7 * lip[..., None]
        if name == 'leg': r = np.minimum(r + .45 * step(-a, .22, .34) * (1 - step(-a, .82, .92)) * (c.max(2) < .12), 1)  # no light glances off the insides of his legs
        out[i, j], high[i, j], metal[i, j], rough[i, j], glow[i, j] = c, h, me, r, g
    return np.clip(out, 0, 1), high * size / 1024, metal, rough, np.clip(glow, 0, 1)


def uv(name, a, z):
    _, _, _, (u0, u1), (v0, v1), (z0, z1) = AREAS[name]; return (u0 + .002 + (u1 - u0 - .004) * (abs(a) if name in FOLD else (a + 1) / 2), v0 + (v1 - v0) * (z - z0) / (z1 - z0))


def shells(name, at, thick=.008):
    """A solid piece of its own for every raised plate, so that its edges are as sharp as they are drawn. `at(a, z, up)`: a point of the surface or above it."""
    P, F, U = [], [], []; plates, _, span = AREAS[name][:3]; vec = lambda p, up=None: np.array(at(p[0], p[1], p[2] if up is None else up))
    def put(points, flat): n = len(P); P.extend(tuple(p) for p in points); U.extend(flat); return n
    def face(ids, way):  # faces look along `way`
        q = [np.array(P[i]) for i in ids]; n = np.cross(q[1] - q[0], q[-1] - q[0]) if len(q) == 3 else np.cross(q[2] - q[0], q[3] - q[1]); F.append(ids if n @ way > 0 else ids[::-1])
    for outline, _, up, *more in plates:
        if not up: continue
        ridges = more[0] if more else []; rim = []
        for p, q in zip(outline, outline[1:] + outline[:1]):
            p, q = [np.array([*r[:2], r[2] if len(r) > 2 else up]) for r in (p, q)]; n = max(1, math.ceil(math.hypot((q[0] - p[0]) * span, q[1] - p[1]) / .032))
            rim += [p + (q - p) * k / n for k in range(n)]
        if name in FOLD and min(p[0] for p in rim) < 0 < max(p[0] for p in rim): rim = [q for p, k in zip(rim, rim[1:] + rim[:1]) for q in ([p, p + (k - p) * p[0] / (p[0] - k[0])] if p[0] * k[0] < 0 else [p])]
        n = len(rim); flat = np.array([(p[0] * span, p[1]) for p in rim]); turn = np.sign(sum(np.cross(np.append(flat[i - 1], 0), np.append(flat[i], 0))[2] for i in range(n)))
        shut = [abs(rim[i][0]) == 1 and abs(rim[(i + 1) % n][0]) == 1 for i in range(n)]  # it goes on on the other side of the seam
        inward = []; inner = []
        for i in range(n): d = flat[(i + 1) % n] - flat[i]; inward.append(np.array([-d[1], d[0]]) * turn / np.hypot(*d))
        for i in range(n):
            m, k = inward[i - 1], inward[i]; want = np.array([0. if shut[i - 1] else .0028, 0. if shut[i] else .0028])
            x = np.linalg.solve([m, k], want) if abs(m[0] * k[1] - m[1] * k[0]) > .15 else (m + k) / 2 * want.max()
            if np.hypot(*x) > .006: x *= .006 / np.hypot(*x)
            inner.append(flat[i] + x)
        pts, hs, edges = [Vector(p) for p in inner], [p[2] for p in rim], [(i, (i + 1) % n) for i in range(n)]; corner = {(round(p[0], 4), round(p[1], 4)): i for i, p in enumerate(rim)}
        for ridge in ridges:
            last = None
            for p in ridge:
                key = (round(p[0], 4), round(p[1], 4))
                if key not in corner: corner[key] = len(pts); pts.append(Vector((p[0] * span, p[1]))); hs.append(p[2])
                if last is not None: edges.append((last, corner[key]))
                last = corner[key]
        if not ridges:  # a wide plate follows the limb beneath it
            for x in np.arange(flat[:, 0].min(), flat[:, 0].max(), .024):
                for y in np.arange(flat[:, 1].min(), flat[:, 1].max(), .024):
                    if abs(x / span) < .985 and inside(np.array(x / span), np.array(y), outline, span) > .011: pts.append(Vector((x, y))); hs.append(up * 1.25)
        crest = len(edges); mid = [i for i in range(n) if name in FOLD and abs(rim[i][0]) < 1e-9]; edges += [tuple(mid)] if len(mid) == 2 else []
        got, wires, faces, from_, by, _ = delaunay_2d_cdt(pts, edges, [], 1, 1e-6); hs = [np.mean([hs[k] for k in f]) if f else up for f in from_]
        crease = {tuple(sorted(e)) for e, f in zip(wires, by) if any(n <= k < crest for k in f)}; beside = {}
        for k, f in enumerate(faces):
            for e in zip(f, [*f[1:], f[0]]): beside.setdefault(tuple(sorted(e)), []).append(k)
        group = list(range(len(faces)))  # what lies between two ridges is one smooth facet
        find = lambda k: k if group[k] == k else find(group[k])
        for e, k in beside.items():
            if len(k) == 2 and e not in crease: group[find(k[0])] = find(k[1])
        spots = [(v[0] / span, v[1], h) for v, h in zip(got, hs)]; way = lambda ids: sum(vec(spots[i], spots[i][2] + .01) - vec(spots[i]) for i in ids)
        for g in {find(k) for k in range(len(faces))}:
            mine = [f for k, f in enumerate(faces) if find(k) == g]; ids = sorted({i for f in mine for i in f}); where = [vec(spots[i]) for i in ids]; mid = np.mean(where, 0)
            # a hair wider than it is, so that the facets are not welded together and keep their hard edges
            first = put([p if abs(spots[i][0]) == 1 else p + (p - mid) / np.linalg.norm(p - mid) * 4e-5 for i, p in zip(ids, where)], [uv(name, *spots[i][:2]) for i in ids]); slot = {i: first + k for k, i in enumerate(ids)}
            for f in mine: face([slot[i] for i in f], way(f))
        lip = [(p[0], p[1], p[2]) for p in zip(np.array(inner)[:, 0] / span, np.array(inner)[:, 1], [p[2] for p in rim])]; low = [max(p[2] - thick, -.004) if p[2] > .017 else -.004 for p in rim]
        middle = lambda i, s: (flat[i] + inward[i] * s) / [span, 1]
        rows = [put([vec(p) for p in lip], [uv(name, *p[:2]) for p in lip]), put([vec(p, p[2] - .0024) for p in rim], [uv(name, *p[:2]) for p in rim]),
                put([vec(p, p[2] - .0025) for p in rim], [uv(name, *(p[:2] + (np.array(l[:2]) - p[:2]) * .1)) for p, l in zip(rim, lip)]), put([vec(p, b) for p, b in zip(lip, low)], [uv(name, *(p[:2] + (np.array(l[:2]) - p[:2]) * .8)) for p, l in zip(rim, lip)])]
        for i in range(n):
            if shut[i]: continue
            k = (i + 1) % n; out = vec((*middle(i, -.002), 0), .005) - vec((*middle(i, 0), 0), .005); over = vec(rim[i], .01) - vec(rim[i], 0)
            face([rows[1] + i, rows[1] + k, rows[0] + k, rows[0] + i], over); face([rows[3] + i, rows[3] + k, rows[2] + k, rows[2] + i], out)
        if max(low) > 0:  # a plate that stands off has an inner side too
            under = put([vec((q[0], q[1], 0), min(low) if f and min(f) >= n and h < thick else low[min(f)] if f and min(f) < n else max(h - thick, -.004)) for q, h, f in zip(spots, hs, from_)], [uv('plain', q[0], (q[1] - FOOT) / (TOP - FOOT)) for q in spots])
            for f in faces: face([under + i for i in f], -way(f))
    return P, F, U


def join(*pieces):
    P, F, U = [], [], []
    for p, f, u in pieces: F += [[i + len(P) for i in q] for q in f]; P += p; U += u
    return P, F, U


def weave(rings, name, zs, cols):
    """Rows of points become faces; the seam lies at the back."""
    P, F, U = [], [], []
    for ring, z in zip(rings, zs):
        for k in range(cols + 1): P.append(ring[k]); U.append(uv(name, -1 + 2 * k / cols, z))
    for i in range(len(rings) - 1):
        for k in range(cols): a = i * (cols + 1) + k; F.append([a, a + 1, a + cols + 2, a + cols + 1])
    V = np.array([tuple(p) for p in P]); Q = V[np.array(F)]; mid = np.repeat([V[i * (cols + 1):(i + 1) * (cols + 1)].mean(0) for i in range(len(rings) - 1)], cols, 0)
    if (np.cross(Q[:, 2] - Q[:, 0], Q[:, 3] - Q[:, 1]) * (Q.mean(1) - mid)).sum() < 0: F = [f[::-1] for f in F]  # faces look outwards
    return P, F, U


BODY = []  # his two legs, which the hips are fitted over


def pelvis(trees, rows=24, cols=14):
    """Briefs of armour from the belt down, under him and up behind, over the open lower edge of the sculpted suit."""
    S = np.linspace(1.065, .485, 59); X = np.linspace(-.14, .14, 29); mid = Vector((0, -.012, .87)); R = np.full((59, 29), np.nan)
    def way(s): t = min(max((.87 - s) / .25, 0), 1) * math.pi; return Vector((0, -math.cos(t), -math.sin(t))), Vector((0, mid.y, .87 + max(s - .87, 0) + max(.62 - s, 0))), math.sin(t)
    for i, s in enumerate(S):
        d, c, under = way(s)
        for k, x in enumerate(X):
            if under > .3 and abs(x) > .025: continue
            hits = [t.ray_cast(c + Vector((x, 0, 0)) + d * .25, -d, .25) for t in trees]; R[i, k] = max([.25 - h[3] for h in hits if h[0]], default=np.nan)
        ok = ~np.isnan(R[i])
        if ok.any(): R[i] = np.interp(X, X[ok], R[i][ok]) - (np.maximum(np.abs(X) - .025, 0) ** 2 * 4 if under > .3 else 0)
    ok = ~np.isnan(R[:, 14]); R = np.stack([np.interp(np.arange(59), np.flatnonzero(ok), q[ok]) for q in R.T], 1); most = R.copy()
    for _ in range(6): R[1:-1] = (R[:-2] + 2 * R[1:-1] + R[2:]) / 4; R[:, 1:-1] = (R[:, :-2] + 2 * R[:, 1:-1] + R[:, 2:]) / 4; R = np.maximum(R, most - .004)
    def at(a, s, up):
        i, k = np.clip((1.065 - s) / .01, 0, 57.999), np.clip((a * .16 + .14) / .01, 0, 27.999); m, n = int(i), int(k); u, v = i - m, k - n; d, c, _ = way(s)
        q = c + d * float((R[m, n] * (1 - v) + R[m, n + 1] * v) * (1 - u) + (R[m + 1, n] * (1 - v) + R[m + 1, n + 1] * v) * u + up + .009); return q.x + a * .16, q.y, q.z
    P, F, U = [], [], []; zs = np.linspace(1.034, .492, rows + 1)
    for i, s in enumerate(zs):
        w = np.interp(s, [.49, .62, .662, .70, .745, .787, .828, .845, .862, .90], [.058, .054, .042, .035, .033, .040, .074, .105, .130, .130]) / .16
        for k in range(cols + 1): a = w * (2 * k / cols - 1); P.append(at(a, s, -.014 if k in (0, cols) or i in (0, rows) else 0)); U.append(uv('pelvis', a, s))
    for i in range(rows):
        for k in range(cols): j = i * (cols + 1) + k; F.append([j, j + 1, j + cols + 2, j + cols + 1])
    V = np.array(P); Q = V[np.array(F)]; out = np.array([way(s)[0] for s in (zs[1:] + zs[:-1]) / 2]).repeat(cols, 0)
    if (np.cross(Q[:, 2] - Q[:, 0], Q[:, 3] - Q[:, 1]) * out).sum() < 0: F = [f[::-1] for f in F]
    return join((P, F, U), shells('pelvis', at))


def tube(tree, line, name, zs, cols, side, most):
    """Wraps the body from its own axis outwards. `line(z)`: the axis; `most`: how far to look."""
    plates, lights, span = AREAS[name][:3]; A = np.linspace(-1, 1, cols + 1); radii = np.full((len(zs), cols + 1), np.nan)
    if name == 'leg':  # the bones run near the front of the shin: look from the middle of the limb instead, as the picture does
        far = lambda c, d: (lambda h: h[3] if h[0] else np.nan)(tree.ray_cast(Vector(c), Vector(d), most)); mid = []
        for z in zs:
            x, y, _ = line(max(z, .175)); h = max(z, .175); y += (far((x, y, h), (0, 1, 0)) - far((x, y, h), (0, -1, 0))) / 2; p, q = far((x, y, h), (1, 0, 0)), far((x, y, h), (-1, 0, 0)); mid.append((x + ((p - q) / 2 if z < .78 else np.nan), y))
        mid = np.array(mid); mid[:, 0] = np.where(np.isnan(mid[:, 0]) & (zs > .7), mid[zs < .78][-1, 0] + (np.array([line(z)[0] for z in zs]) - line(.78)[0]), mid[:, 0])
        for k in 0, 1: ok = ~np.isnan(mid[:, k]); y = np.interp(zs, zs[ok], mid[ok, k]); mid[:, k] = np.convolve(np.pad(y, 9, mode='edge'), np.hanning(21)[1:-1] / 10, 'valid')
        line = lambda z: [np.interp(z, zs, mid[:, 0]), np.interp(z, zs, mid[:, 1]), z]
    for i, z in enumerate(zs):
        drop = sag(A) if name == 'belt' else A * 0; c = Vector((*line(z)[:2], max(z, .175) if name == 'leg' else z))  # below the ankle the shaft goes straight on into the boot
        for k, a in enumerate(A):
            t = a * math.pi; d = Vector((side * math.sin(t), -math.cos(t), 0)); hit = tree.ray_cast(c - Vector((0, 0, drop[k])), d, most)
            r = hit[3] if hit[0] else np.nan
            if name == 'leg' and d.x * side < -.05: r = np.nanmin([r, (abs(c.x) - .003) / abs(d.x)])  # his legs do not pass through each other
            radii[i, k] = r
    for i in range(len(zs)):  # nothing met: as round as its neighbours
        bad = np.isnan(radii[i]); radii[i][bad] = np.interp(np.flatnonzero(bad), np.flatnonzero(~bad), radii[i][~bad]) if (~bad).any() else .07
    soft = radii.copy()
    for _ in range(2): soft[1:-1] = (soft[:-2] + 2 * soft[1:-1] + soft[2:]) / 4; soft = (np.roll(soft[:, :-1], 1, 1) + 2 * soft[:, :-1] + np.roll(soft[:, :-1], -1, 1)) / 4; soft = np.concatenate([soft, soft[:, :1]], 1)
    if name == 'leg': BODY.append(tree)
    zs = np.asarray(zs)
    if name == 'leg':  # calves and knees curve as they do in the picture
        hump = lambda mid, wide: np.exp(-((zs - mid) / wide) ** 2)[:, None]; back = step(np.abs(A), .40, .85)[None]; soft = soft + hump(.415, .055) * (.004 + .012 * back) - hump(.555, .035) * .009 * back - hump(.215, .06) * (.002 + .006 * back) + hump(.80, .07) * .005 * (1 - back) * step(A, -.35, -.05)[None]
    if name == 'leg': soft = np.where((zs > .87)[:, None], np.maximum(soft, radii), soft)  # nothing of the hips comes through
    drop = sag if name == 'belt' else (lambda a: 0.)
    def at(a, z, up):  # above the smoothed body; a plate knows nothing of the seam at the back
        i = np.clip(np.interp(z, zs, np.arange(len(zs))), 0, len(zs) - 1.001); k = np.clip((a + 1) / 2 * cols, 0, cols - .001); m, n = int(i), int(k); u, v = i - m, k - n
        r = (soft[m, n] * (1 - v) + soft[m, n + 1] * v) * (1 - u) + (soft[m + 1, n] * (1 - v) + soft[m + 1, n + 1] * v) * u + up; t = a * math.pi; c = line(z)
        return c[0] + side * math.sin(t) * r, c[1] - math.cos(t) * r, (z if name == 'leg' else 1.078 + (z - 1.078) * (1 - .22 * float(step(abs(a), .10, .20)))) - drop(a)
    guard = next(q[0] for q in LEG if q[1] is KNEE)
    if name == 'leg': under = lambda a, z: .006 - .018 * float(step(z, .80, .85) * step(-a, -.14, .02)) - .010 * float(step(z, .90, .95)) - .016 * float(step(inside(np.array(a), np.array(z), guard, span), -.002, .022))  # its top end lies under the hips; behind the guard the knee has room to bend
    else: under = lambda a, z: .007 * float(step(z, 1.052, 1.055) * (1 - step(z, 1.101, 1.104))) - .003 - .012 * (z < 1.051 or z > 1.105)
    skin = .006 if name == 'leg' else .002; bare = slice(None, None, 2 if name == 'leg' else 1); rows, across = zs[::4 if name == 'leg' else 1], A[bare]; rows = rows[rows < .97]  # the plates carry the detail, so the undersuit can be coarser
    if name == 'belt': rows = np.array([1.050, 1.0522, 1.0545, 1.056, 1.078, 1.100, 1.1015, 1.1035, 1.106])
    return join(*([pelvis(BODY[-2:] + [tree])] if name == 'belt' else []), weave([[at(a, z, under(a, z)) for a in across] for z in rows], name, rows, len(across) - 1), shells(name, lambda a, z, up: at(a, z, up + skin)))


# the boot's side view on the sheet: how high its upper reaches along the foot, how wide it is, and how high the sole comes from the heel (0) to the toe (1)
MID, HALF, LONG = .0845, .1685, .337  # the foot's middle, half its length, and all of it
HIGH = [-.083, -.079, -.070, -.056, -.040, -.02, .04, .070, .098, .120, .148, .180, .210, .235, .247, .252], [.046, .076, .104, .128, .140, .150, .160, .152, .132, .108, .088, .073, .061, .050, .041, .028]
WIDE = [-.083, -.079, -.066, -.045, 0, .05, .10, .15, .185, .212, .234, .246, .252], [.013, .025, .036, .042, .044, .044, .049, .049, .042, .032, .020, .011, .004]
BRIM = [0, .20, .30, .45, .70, .86, 1], [.054, .054, .040, .033, .029, .031, .034]
round_ = lambda b: MID + HALF * np.sign(np.cos(b * math.pi)) * np.abs(np.cos(b * math.pi)) ** .8  # how far along the foot, going round it from the toe


cutin = lambda l, part: .013 * float(step(l, .19, .25)) * max(0, 1 - part)  # the front of the sole slopes back underneath


def boot(ankle, ahead, floor, side, rows=30, cols=36):
    """An upper lofted from heel to toe, on a sole. `ahead`: the way the foot points."""
    f = Vector(ahead).normalized(); out = Vector((0, 0, 1)).cross(f); out = out if out.x * side > 0 else -out; ground = floor - .012
    def at(a, l, up):
        w, top = np.interp(l, *WIDE), np.interp(l, *HIGH); t = min(abs(a) / .6, 1) * math.pi / 2; c, s = max(math.cos(t), 0) ** .85, math.sin(t) ** .78; n = Vector((0, s / max(w, .02), c / max(top, .03))).normalized()
        ends = step(l, .18, .252) - step(-l, .03, .083); push = Vector((ends, n.y * (1 - .5 * abs(ends)), n.z)).normalized() * up; w *= max(0, 1 - max(0, abs(a) - .6) / .4)
        q = Vector((ankle[0], ankle[1], 0)) + f * (l + push.x) + out * math.copysign(w * s + push.y, a or 1) * (1 if a else 0); return q.x, q.y, ground + .018 + (top - .018) * c + push.z
    ls = -.083 + .335 * (.5 - .5 * np.cos(np.linspace(0, math.pi, rows))); A = np.linspace(-1, 1, cols + 1); shut = lambda ring: [tuple(np.mean(ring, 0))] * len(ring); rings = [[at(a, l, 0) for a in A] for l in ls]
    upper = weave([shut(rings[0])] + rings + [shut(rings[-1])], 'boot', [ls[0], *ls, ls[-1]], cols)
    n = 56; B = np.linspace(-1, 1, n + 1); tread = []
    for strip in (((0, None), (0, .0035)), ((.0, .0036), (.10, .0070), (.55, .0072), (.94, .0056)), ((.9401, .0055), (.98, -.012))):  # under, round and over: hard edges between them
        soles = []
        for part, more in strip:
            ring = []
            for b in B:
                l = round_(b); u = (l + .084) / LONG; end = abs(b) in (0, 1) or more is None; more = more or 0; w = 0 if end else np.interp(l, *WIDE) * min(1, 3 * math.sin(abs(b) * math.pi)); t = np.clip((l - MID) / HALF, -1, 1)
                q = Vector((ankle[0], ankle[1], 0)) + f * (l + more * t) + out * math.copysign(max(w + more * math.sqrt(1 - t * t), 0), b) * (not end)
                q -= f * cutin(l, part); ring.append((q.x, q.y, ground + np.interp(u, *BRIM) * part + .005 * step(l, .19, .24) * (1 - part)))
            soles.append(ring)
        P, F, U = weave(soles, 'sole', [q[0] for q in strip], n); mid = np.array([ankle[0], ankle[1], 0]) + np.array(f) * MID + [0, 0, ground + .015]
        U = [uv('sole', B[k % (n + 1)], .0005 + .97 * np.interp((round_(B[k % (n + 1)]) + .084) / LONG, *BRIM) * strip[k // (n + 1)][0]) for k in range(len(P))]
        way = [np.cross(np.subtract(P[q[2]], P[q[0]]), np.subtract(P[q[3]], P[q[1]])) @ (np.mean([P[i] for i in q], 0) - mid) for q in F]; tread.append((P, F if sum(way) > 0 else [q[::-1] for q in F], U))
    def edge(b, z, up):  # the side of the sole, which its segments stand on
        l = round_(b); t = np.clip((l - MID) / HALF, -1, 1); m = .0072 + up; q = Vector((ankle[0], ankle[1], 0)) + f * (l + m * t) + out * math.copysign(np.interp(l, *WIDE) * min(1, 3 * math.sin(abs(b) * math.pi)) + m * math.sqrt(1 - t * t), b) * (abs(b) not in (0, 1))
        q -= f * cutin(l, z / .031); return q.x, q.y, ground + z
    return join(upper, *tread, shells('boot', at), shells('sole', edge))


def collar(tree, axis, cols=64, rows=9):
    """A stand-up collar: low under his chin, high at the nape, its rim turned in."""
    A = np.linspace(-1, 1, cols + 1); rings = []
    for u in np.linspace(0, 1, rows):
        ring = []
        for a in A:
            z = (1.462 + .030 * abs(a)) * (1 - u) + (1.527 + .036 * abs(a) ** 1.4) * u; t = a * math.pi; c = Vector((0, axis(z), z)); d = Vector((math.sin(t), -math.cos(t), 0)); hit = tree.ray_cast(c, d, .16)
            ring.append(((hit[3] if hit[0] else np.nan), c, d))
        r = np.array([q[0] for q in ring]); ok = ~np.isnan(r); r = np.interp(np.arange(len(r)), np.flatnonzero(ok), r[ok])
        rings.append([tuple(c + d * (k + .005 + .004 * u)) for k, (_, c, d) in zip(r, ring)])
    rings.append([tuple(np.array(p) * [.95, 1, 1] + [0, 0, -.004]) for p in rings[-1]])
    P, F, U = weave(rings, 'leg', [.80 + .10 * i / rows for i in range(len(rings))], cols)
    return P, F, [uv('plain', a, z) for z in np.linspace(.1, .9, len(rings)) for a in A]
