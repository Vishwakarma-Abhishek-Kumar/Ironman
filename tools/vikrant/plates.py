"""The armour of his legs, which the sculpted model lacks: plates raised out of a dark undersuit, after the character sheet.
Everything is drawn once for his left leg, on the leg unrolled: across, 0 is the front, .5 the outer side and 1 the back;
upwards, the height on the model as it was sculpted (knee .556, ankle .093). The right leg is its mirror image.
The outlines were traced on the sheet's own front, side and back views, unrolled the same way; legs.png holds its finer shading."""
import math, os
import bpy, bmesh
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
SKIN = PLATE * 1.  # smooth, without the grooves of PLATE
LEG = [
    ([(-1, .44), (1, .44), (1, 1.02), (-1, 1.02)], SKIN, 0),
    ([(.045, .945), (.085, .965), (.135, 1.004), (.245, 1.006), (.295, .972), (.275, .93), (.232, .872), (.115, .815), (.040, .820), (.022, .89)], LIGHT, .012, [[(.245, 1.006, .012), (.165, .945, .020), (.110, .870, .020), (.115, .815, .012)], [(.275, .93, .012), (.165, .945, .020)], [(.045, .945, .012), (.110, .870, .020), (.040, .820, .012)]]),  # the long plate on the thigh
    ([(.50, 1.0), (.565, .985), (.610, .945), (.622, .885), (.575, .822), (.515, .780), (.43, .745), (.355, .762), (.318, .81), (.335, .87), (.37, .93), (.425, .975)], WHITE * .84, .012, [[(.50, 1.0, .012), (.485, .90, .020), (.43, .815, .019), (.43, .745, .012)], [(.622, .885, .012), (.485, .90, .020), (.335, .87, .012)], [(.515, .780, .012), (.43, .815, .019), (.318, .81, .012)]]),  # the shield beside it
    ([(.655, 1.0), (.76, .985), (.78, .962), (.665, .955)], GOLD, .010),
    ([(.010, .817), (.112, .816), (.105, .745), (.15, .717), (.215, .712), (.205, .703), (-.005, .705), (.012, .74)], GOLD, .010), ([(.036, .810), (.088, .810), (.080, .738), (.068, .716), (.036, .716), (.040, .742)], LIGHT, 0), ([(-.085, .772), (-.004, .792), (.000, .738), (-.022, .708), (-.050, .712)], LIGHT, .009),
    # below the skin of hips and thighs (see shorts) the black armour is a segment for every field between the picture's gaps
    ([(-1, .700), (-.80, .693), (-.70, .652), (-.80, .650), (-1, .670)], PLATE, .009), *[(q, PLATE, .007) for z in (.638, .608, .578) for q in ([(.79, z + .020), (1, z + .024), (1, z), (.80, z - .003)], [(-.79, z + .020), (-1, z + .024), (-1, z), (-.80, z - .003)])], *both([(.80, .567), (1, .570), (1, .520), (.93, .512), (.82, .548)], PLATE, .007),
    ([(.525, .600), (.56, .614), (.755, .640), (.765, .572), (.70, .560), (.54, .563)], PLATE, .007), 
    ([(.345, .354), (.44, .362), (.50, .333), (.605, .305), (.622, .25), (.585, .205), (.50, .176), (.385, .204), (.365, .27)], PLATE, .007), ([(.330, .352), (.350, .27), (.370, .206), (.20, .200), (.125, .215), (.135, .29), (.20, .345)], PLATE, .006), ([(-.105, .285), (-.16, .345), (-.30, .385), (-.345, .31), (-.32, .24), (-.35, .180), (-.12, .205)], PLATE, .006), ([(-.315, .383), (-.40, .372), (-.52, .316), (-.61, .300), (-.622, .25), (-.585, .205), (-.365, .178), (-.335, .24), (-.360, .31)], PLATE, .007),
    *both([(.652, .302), (.75, .322), (.885, .355), (.885, .285), (.76, .262), (.648, .265)], PLATE, .007), *both([(.648, .258), (.76, .254), (.885, .277), (.87, .205), (.70, .205), (.640, .215)], PLATE, .006), *both([(.905, .335), (1, .325), (1, .268), (.91, .262)], PLATE, .008), *both([(.90, .254), (1, .260), (1, .222), (.895, .218)], PLATE, .006),
    ([(-.065, .668), (-.030, .694), (.035, .703), (.19, .706), (.228, .676), (.205, .650), (.13, .645), (-.04, .640)], SLATE, .010),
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
LIGHTS = [('soft', [(.545, .972), (.590, .942), (.603, .886), (.562, .828), (.525, .800), (.555, .885)]), ('soft', [(.345, .855), (.392, .872), (.385, .812), (.412, .768), (.385, .764), (.345, .795)]), [(-.004, .358), (.137, .359), (.110, .302), (.022, .302)], *[way([(.948, .388), (1, .389), (1, .341), (.962, .341)]) for way in (list, flip)]]
# fine seams scored into the black armour
SEAMS = [[(.6, .4), (.66, .418), (.63, .445)], [(.375, .33), (.48, .3), (.6, .29)], [(.48, .3), (.49, .18)], [(.14, .27), (.35, .255)], [(.25, .35), (.24, .2)], [(-.12, .27), (-.33, .285)], [(-.22, .36), (-.21, .19)], [(-.34, .3), (-.46, .285), (-.61, .28)], [(-.46, .285), (-.47, .18)], [(.53, .635), (.6, .65), (.72, .678)], [(.55, .59), (.66, .6), (.66, .56)], [(-.36, .6), (-.5, .59), (-.72, .6)], [(-.5, .59), (-.52, .54)], [(-.38, .69), (-.52, .68)], [(-.3, .665), (-.88, .675)], [(.93, .515), (.93, .565)], [(-.93, .515), (-.93, .565)]]
# and between the panels of hips, thighs and inner knees; 1: a valley in the mesh too
HIPS = [(1, [(-.986, 1.006), (-1.0, 1.006)]), (1, [(1.0, 1.006), (.873, 1.006), (.858, 1.005), (.818, .998), (.767, .993), (.716, .986), (.593, .961), (.568, .953), (.556, .943), (.567, .933), (.586, .927), (.615, .923), (.674, .912), (.687, .911), (.807, .893), (.858, .887), (.985, .862), (1.0, .854)]), (1, [(-1.0, .854), (-.982, .848), (-.962, .844), (-.885, .834), (-.802, .83), (-.706, .829)]), (1, [(-.815, .99), (-.819, .931), (-.81, .897), (-.776, .853), (-.753, .838), (-.734, .831)]), (0, [(-1.0, 1.006), (-.998, .993), (-.983, .979), (-.967, .951)]), (0, [(-.967, .951), (-.901, .969), (-.88, .979), (-.89, 1.006)]), (1, [(-.967, .951), (-1.0, .936)]), (1, [(1.0, .936), (.975, .927), (.891, .908), (.794, .894)]), (1, [(-.819, .928), (-.87, .92), (-.901, .912), (-.93, .907), (-.973, .886), (-1.0, .858)]), (1, [(1.0, .858), (.999, .856)]), (0, [(-.93, .907), (-.858, .885), (-.805, .89)]), (0, [(.677, 1.006), (.642, 1.006), (.635, 1.004), (.541, .957)]), (1, [(.857, .885), (.905, .868), (.933, .854), (.973, .824), (.993, .822), (1.0, .815)]), (1, [(-1.0, .815), (-.995, .793), (-1.0, .777)]), (1, [(1.0, .777), (.993, .761), (.956, .743), (.919, .731), (.868, .709), (.817, .698)]), (1, [(-.995, .81), (-.977, .806), (-.946, .802), (-.873, .797), (-.736, .794), (-.532, .793)]), (1, [(.934, .853), (.914, .837), (.906, .825), (.944, .822), (.941, .82), (.9, .808), (.859, .778), (.82, .768), (.766, .758), (.739, .748), (.729, .742), (.731, .73), (.746, .718), (.768, .71), (.817, .698)]), (1, [(.934, .726), (.965, .718), (.98, .712), (1.0, .708)]), (1, [(-1.0, .708), (-.991, .706), (-.964, .704), (-.918, .704), (-.909, .703), (-.611, .702)]), (0, [(-.937, .799), (-.905, .777), (-.899, .754), (-.901, .742), (-.874, .729), (-.841, .703)]), (0, [(.992, .759), (1.0, .759)]), (0, [(-1.0, .759), (-.632, .762)]), (0, [(.961, .732), (1.0, .732)]), (0, [(-1.0, .732), (-.9, .733), (-.614, .733)]), (1, [(-.652, .821), (-.627, .817), (-.575, .814), (-.507, .794), (-.563, .792), (-.572, .79), (-.588, .754), (-.581, .726), (-.564, .724)]), (0, [(.726, .754), (.761, .75), (.811, .742), (.855, .738), (.875, .737), (.957, .737)]), (1, [(-.021, 1.006), (-.03, 1.001), (-.075, .94), (-.151, .885), (-.191, .862), (-.25, .839), (-.289, .828)]), (1, [(.098, 1.006), (.09, 1.006), (.069, .982), (.038, .964), (-.06, .928), (-.146, .889)]), (0, [(.067, .971), (.195, .944)]), (1, [(.18, .934), (.105, .923), (-.012, .9), (-.094, .879), (-.181, .853), (-.251, .837)]), (1, [(.116, .893), (-.108, .848), (-.196, .835), (-.264, .827)]), (1, [(-.015, .866), (-.075, .826), (-.118, .821), (-.129, .817), (-.219, .775), (-.337, .73), (-.417, .706), (-.482, .693), (-.413, .689), (-.445, .685), (-.445, .672)]), (0, [(-.128, .819), (-.101, .791), (-.024, .737)]), (1, [(.0, .741), (-.05, .729), (-.14, .712), (-.221, .7), (-.271, .695), (-.27, .689), (-.376, .677), (-.445, .672)]), (1, [(.549, .799), (.584, .773), (.602, .735), (.625, .719), (.65, .711), (.69, .705), (.749, .691), (.82, .668), (.858, .657), (.886, .651)]), (0, [(.604, .724), (.737, .731), (.799, .758)]), (1, [(.185, .714), (.256, .702), (.343, .684), (.529, .64)]), (0, [(.395, .674), (.451, .686), (.604, .724)]), (0, [(.575, 1.006), (.6, .962), (.655, .955)]), (1, [(-.33, .69), (-.36, .64), (-.33, .59), (-.24, .56)]), (1, [(-.36, .64), (-.55, .625), (-.8, .64)]), (1, [(-.3, .515), (-.45, .545), (-.6, .55), (-.8, .545)]), (0, [(-.55, .625), (-.6, .55), (-.57, .5)]), (0, [(-.55, .69), (-.55, .625)])]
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
# the belt: across, round the waist; upwards, its height before it hangs down to the buckle
BELT = [*both([(.200, 1.054), (.245, 1.100), (.40, 1.106), (.575, 1.106), (.550, 1.052), (.36, 1.050)], LIGHT * .9, .008, [[(.245, 1.100, .008), (.34, 1.070, .015), (.200, 1.054, .008)], [(.34, 1.070, .015), (.50, 1.086, .015), (.575, 1.106, .008)], [(.50, 1.086, .015), (.550, 1.052, .008)]]), *both([(.43, 1.052), (.550, 1.052), (.570, 1.095), (.505, 1.084)], GOLD, 0), *both([(.236, 1.063), (.268, 1.0925), (.40, 1.098), (.478, 1.098), (.425, 1.061), (.36, 1.059)], SKIN, 0),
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


def panels(a, z):
    """For the skin of the thighs: metres to the nearest seam, and for every panel between them a tone of its own, -1 to 1."""
    far = np.full(a.shape, 9.); du, dv = abs(a[0, 1] - a[0, 0]), abs(z[1, 0] - z[0, 0])
    for _, line in HIPS:
        u, v = [p[0] for p in line], [p[1] for p in line]; i = np.flatnonzero((z[:, 0] > min(v) - .02) & (z[:, 0] < max(v) + .02)); j = np.flatnonzero((a[0] > min(u) - .1) & (a[0] < max(u) + .1)); s = np.s_[i[0]:i[-1] + 1, j[0]:j[-1] + 1]
        far[s] = np.minimum(far[s], near(a[s], z[s], line, SPAN))
    k = max(1, round(.0012 / dv)), max(1, round(.0012 / (du * SPAN))); open_ = far[::k[0], ::k[1]] > .0015; mark = np.arange(1, open_.size + 1).reshape(open_.shape) * open_
    while True:  # every panel takes the highest number in it; they go on over the seam at the back
        old = mark; m = np.pad(mark, ((1, 1), (0, 0))); mark = np.maximum.reduce([mark, m[2:], m[:-2], np.roll(mark, 1, 1), np.roll(mark, -1, 1)]) * open_
        for ax in 0, 1:  # long strides first
            for way in 1, -1:
                q = np.flip(mark, ax) if way < 0 else mark; o = np.flip(open_, ax) if way < 0 else open_; q = np.moveaxis(q, ax, 0).copy(); o = np.moveaxis(o, ax, 0)
                for i in range(1, len(q)): q[i] = np.maximum(q[i], q[i - 1]) * o[i]
                q = np.moveaxis(q, 0, ax); mark = np.flip(q, ax) if way < 0 else q
        if (mark == old).all(): break
    for _ in range(4): m = np.pad(mark, 1, mode='edge'); mark = np.where(mark, mark, np.maximum.reduce([m[2:, 1:-1], m[:-2, 1:-1], m[1:-1, 2:], m[1:-1, :-2]]))
    names, back = np.unique(mark, return_inverse=True); size = np.bincount(back.ravel()); order = np.argsort(-size); tone = np.zeros(len(names)); tone[order] = [(.7, -.6, .25, -1, 1, -.25, .5)[i % 7] for i in range(len(names))]
    tone = tone[back.reshape(mark.shape)]; i, j = np.minimum(np.arange(a.shape[0]) // k[0], mark.shape[0] - 1), np.minimum(np.arange(a.shape[1]) // k[1], mark.shape[1] - 1); return far, tone[i][:, j]


def draw(a, z, plates, lights=(), span=SPAN, seams=(), art=None):
    """Colour, fine relief, metal, roughness and light, for a grid of points a, z. The plates' own height is in their mesh."""
    art = np.zeros(a.shape) if art is None else art; grain = .5 + .5 * np.sin(z * 1500) * np.sin(a * span * 1500)
    color = DARK * .05 * (np.exp(.3 * art) * (.94 + .12 * grain))[..., None]; high = np.zeros(a.shape); metal = np.ones(a.shape); rough = np.full(a.shape, .97); glow = np.zeros(a.shape)
    def patch(line, more):  # only the part of the picture a line can reach
        u, v = [p[0] for p in line], [p[1] for p in line]; lo, hi = min(u), max(u)
        i, j = np.flatnonzero((z[:, 0] > min(v) - more) & (z[:, 0] < max(v) + more)), np.flatnonzero((a[0] > lo - more / span) & (a[0] < hi + more / span)); return np.s_[i[0]:i[-1] + 1, j[0]:j[-1] + 1] if len(i) and len(j) else np.s_[:0, :0]
    black = np.zeros(a.shape); brush = .035 * (np.sin(a * span * 95 + z * 60) + .5 * np.sin(z * 210 - a * span * 130))
    seam = panels(a, z) if plates is LEG else None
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
        if paint is SKIN and seam:  # satin panels: a dark groove, and beside it an edge that is worn light here and there
            far, tone = seam[0][s], seam[1][s]; wear = .6 + .4 * np.sin(a[s] * 23 + z[s] * 61 + 2 * np.sin(z[s] * 90 - a[s] * 31)); cut = 1 - step(far, .0014, .0026); lip = np.exp(-((far - .0037) / .0011) ** 2) * wear; mat = .021 * (1 + .45 * tone + .5 * np.exp(-((far - .006) / .005) ** 2)) * (1 + .5 * brush[s] / .035 * .12 + .10 * (grain[s] - .5))
            k = np.array((1, 1, 1.07)) * mat[..., None] * (1 - .88 * cut[..., None]) + np.array((.30, .30, .31)) * lip[..., None]; color[s] = color[s] * (1 - o[..., None]) + k * o[..., None]; high[s] -= (.0016 * cut + .0012 * np.exp(-(far / .006) ** 2)) * o
            metal[s] = metal[s] * (1 - o) + .5 * o; rough[s] = rough[s] * (1 - o) + (.67 + .05 * tone + .06 * cut - .07 * lip) * o
    for line in seams:  # grooves, in the black alone
        s = patch(line, .008); d = near(a[s], z[s], line, span); on = black[s]; groove = (1 - step(d, .0005, .0014)) * on; lip = np.exp(-((d - .0021) / .0006) ** 2) * on
        color[s] = color[s] * (1 - .8 * groove + 1.3 * lip)[..., None]; high[s] -= .0009 * groove
    for line in lights:
        if line[0] == 'soft':  # a light along an edge, fading into the silver
            s = patch(line[1], .012); d = inside(a[s], z[s], line[1], span); on = step(d, -.0065, .0005) * (1 - black[s]) * step(color[s][..., 2] / color[s][..., 0], .5, .8); core = step(d, -.0005, .0040); color[s] = color[s] * (1 - on[..., None]) + (np.array((0, .13, .50)) + np.array((.10, .47, .40)) * core[..., None]) * on[..., None]; metal[s] = metal[s] * (1 - on); glow[s] = np.maximum(glow[s], on * (.20 + .60 * core)); continue
        s = patch(line, .008); d = inside(a[s], z[s], line, span); rim = step(d, -.0026, -.0016); lit = step(d, -.0012, .0022); core = step(d, .0015, .0095) ** 1.4; spill = .10 * np.exp(-np.maximum(-d, 0) / .003)
        color[s] = color[s] * (1 - rim[..., None]) + GLASS * rim[..., None]; color[s] = color[s] * (1 - lit[..., None]) + (np.array((.02, .10, .45)) + np.array((.45, .62, .40)) * core[..., None]) * lit[..., None]; glow[s] = np.maximum(glow[s], np.maximum(spill, lit * (.20 + .72 * core))); metal[s] = metal[s] * (1 - lit)
    return color, high, metal, rough, glow


# where each part lies in the one picture they share: across from u0 to u1, upwards from v0 to v1 over z0 to z1
AREAS = {'leg': (LEG, LIGHTS, SPAN, (0, .70), (0, 1), (FOOT, TOP)), 'boot': (BOOT, [], .15, (.71, 1), (0, .36), (-.10, .255)), 'sole': (SOLE, [], .40, (.71, 1), (.37, .47), (0, .072)),
         'belt': (BELT, [[(1, 1.073), (.988, 1.071), (.990, 1.054), (1, 1.052)]], .42, (.71, 1), (.48, .58), (1.015, 1.11)), 'plain': ([], [], .1, (.71, 1), (.96, 1), (0, 1))}


FOLD = {'boot', 'sole', 'belt'}  # both halves share one picture, twice as fine


def sheet(size=2048):
    out = np.zeros((size, size, 3)); out[:] = DARK; high, metal, rough, glow = np.zeros((size, size)), np.zeros((size, size)), np.full((size, size), .7), np.zeros((size, size))
    im = bpy.data.images.load(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'legs.png')); im.colorspace_settings.name = 'Non-Color'; fine = np.empty(im.size[0] * im.size[1] * 4, 'f'); im.pixels.foreach_get(fine); fine = (fine.reshape(im.size[1], im.size[0], 4)[..., 0] - .5) / .45
    for name, (plates, lights, span, (u0, u1), (v0, v1), (z0, z1)) in AREAS.items():
        i = slice(int(v0 * size), int(v1 * size)); j = slice(int(u0 * size), int(u1 * size)); n, m = i.stop - i.start, j.stop - j.start; art = None
        if name == 'leg':
            y, x = np.linspace(0, im.size[1] - 1.01, n), np.linspace(0, im.size[0] - 1.01, m); q, k = y.astype(int), x.astype(int); fy, fx = (y - q)[:, None], (x - k)[None]
            keep = 1 - .8 * step(y / im.size[1] * (TOP - FOOT) + FOOT, .69, .71)[:, None]; art = keep * ((fine[q][:, k] * (1 - fx) + fine[q][:, k + 1] * fx) * (1 - fy) + (fine[q + 1][:, k] * (1 - fx) + fine[q + 1][:, k + 1] * fx) * fy)  # its fine shading belongs to separate plates
        a, z = np.meshgrid(np.linspace(0 if name in FOLD else -1, 1, m), np.linspace(z0, z1, n)); c, h, me, r, g = draw(a, z, plates, lights, span, SEAMS if name == 'leg' else [], art)
        if name == 'sole':  # rubber, with a bright line along its upper edge
            lip = np.exp(-((z - np.interp((round_(a) + .084) / LONG, *BRIM) * .93 + .0025) / .0009) ** 2); c = c * (1 - lip[..., None]) + WHITE * .7 * lip[..., None]
        if name == 'leg': r = np.minimum(r + .12 * step(-a, .22, .34) * (1 - step(-a, .82, .92)) * (1 - .8 * step(z, .79, .84)) * (c.max(2) < .12), .97)  # no light glances off the insides of his legs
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


AXIS = []  # the middle of each leg, for the skin that goes over both


def shorts(co, faces, suit):
    """Hips and thighs, grown from his own body: one smooth skin from the belt to above his knees. `suit`: the sculpted suit, which ends under it."""
    top = lambda x, y: 1.072 - sag(math.atan2(abs(x), -(y + .02)) / math.pi)  # behind the middle of the belt
    F = [f for f in faces if all(.650 < co[i][2] and abs(co[i][0]) < .215 and co[i][2] < top(*co[i][:2]) for i in f)]; b = bmesh.new(); V = {i: b.verts.new(co[i]) for i in {i for f in F for i in f}}
    for f in F: b.faces.new([V[i] for i in f])
    bmesh.ops.remove_doubles(b, verts=b.verts, dist=1e-5); line = AXIS[0]; back = float(np.mean([line(z)[0] for z in np.linspace(.70, 1., 9)]))
    for x in back, -back:  # an edge down the back of each leg, where its picture begins and ends
        own = [f for f in b.faces if f.calc_center_median().x * x > 0 and f.calc_center_median().y > .02]; bmesh.ops.bisect_plane(b, geom=own + list({e for f in own for e in f.edges} | {v for f in own for v in f.verts}), dist=1e-4, plane_co=(x, 0, 0), plane_no=(1, 0, 0))
    b.verts.index_update(); b.verts.ensure_lookup_table(); p = np.array([v.co[:] for v in b.verts]); n0 = len(p); rim = np.array([v.is_boundary for v in b.verts]); E = np.array([[v.index for v in e.verts] for e in b.edges]); many = np.bincount(E.ravel(), minlength=n0)[:, None]
    def even(q): t = np.zeros_like(q); np.add.at(t, E[:, 0], q[E[:, 1]]); np.add.at(t, E[:, 1], q[E[:, 0]]); return t / many
    first = p
    cod = step(-np.abs(p[:, 0]), -.085, -.035) * step(-p[:, 1], -.055, -.02) * step(p[:, 2], .79, .82)
    for i in range(40): k = np.where(rim, 0, np.maximum(.5 * (i < 5), .5 * cod))[:, None]; p = p * (1 - k) + even(p) * k
    for v, q in zip(b.verts, p): v.co = q
    b.normal_update(); n = np.array([v.normal[:] for v in b.verts]); F = [[v.index for v in f.verts] for f in b.faces]; b.free()
    if n[:, 0] @ p[:, 0] < 0: n = -n; F = [f[::-1] for f in F]
    up = np.full(n0, .011); high = p[:, 2] > .955
    for i in np.flatnonzero(high):  # over the lower end of the suit
        h = suit.ray_cast(Vector(p[i] - n[i] * .012), Vector(n[i]), .05); up[i] = max(.011, h[3] - .012 + .004) if h[0] else .011
    need = up.copy()
    for _ in range(4): up = np.where(high, np.maximum(up, even(up[:, None])[:, 0]), up); up = up * .5 + even(up[:, None])[:, 0] * .5
    up = np.maximum(up, need)
    up += .010 * np.exp(-(p[:, 0] / .040) ** 2 - ((p[:, 2] - .895) / .055) ** 2) * (p[:, 1] < -.05); up = up * step(p[:, 2], .658, .682) - .006 * (1 - step(p[:, 2], .658, .682)); p = p + n * up[:, None]
    # behind, where a point lies on the unrolled leg is read off before it moved, while that edge is straight
    turn_ = lambda pts, own: np.array([math.atan2(abs(q[0]) - (back if own and q[1] > c[1] else c[0]), -(q[1] - c[1])) / math.pi for q in pts for c in [line(min(q[2], 1.))]])
    a, now = turn_(first, True), turn_(p, False); k = step(np.abs(a), .80, .92); a = np.where(k < 1, a * k + now * (1 - k), a); P, G, U = [], [], []; seen = {}
    for f in F:
        side = -1 if np.mean([abs(first[i][0]) for i in f]) < back else 1; behind = np.mean([abs(a[i]) for i in f]) > .5; ids = []
        for i in f:
            k = float(np.clip(a[i], -1, 1)) if not behind or a[i] * side > 0 else float(side)
            if (i, k) not in seen: seen[i, k] = len(P); P.append(tuple(p[i])); z = p[i][2]; U.append(uv('leg', k, min(z, 1.0084 + max(z - 1.0084, 0) * .02)))
            ids.append(seen[i, k])
        G.append(ids)
    P, G, U = valleys(P, G, U)
    return P, G, U


def valleys(P, G, U, deep=.0026):
    """Cuts the faces of the skin along the main seams and lets the cut sink in a little."""
    P, U = [np.array(p) for p in P], [tuple(u) for u in U]; (u0, u1), (v0, v1), (z0, z1) = AREAS['leg'][3:]; at = [np.array([((u[0] - u0 - .002) / (u1 - u0 - .004) * 2 - 1) * SPAN, z0 + (u[1] - v0) / (v1 - v0) * (z1 - z0)]) for u in U]; low = set()
    for p, q in [(np.array([p[0] * SPAN, p[1]]), np.array([q[0] * SPAN, q[1]])) for much, line in HIPS if much for p, q in zip(line, line[1:]) if max(p[1], q[1]) > .69]:
        long = np.hypot(*(q - p)); d = (q - p) / long; new, out = {}, []; co = np.array(at) - p; along, off = co @ d, co @ np.array([-d[1], d[0]])
        near_ = lambda f: along[f].min() < long and along[f].max() > 0 and off[f].min() < 0 < off[f].max() and along[f].max() - along[f].min() < .1
        for f in G:
            if not near_(f): out.append([f]); continue
            ring, cuts = [], []
            for i, k in zip(f, f[1:] + f[:1]):
                ring.append(i)
                if abs(off[i]) < .0012: cuts.append(i); continue
                if off[i] * off[k] < 0 and abs(off[k]) >= .0012:
                    t = off[i] / (off[i] - off[k]); s = along[i] + (along[k] - along[i]) * t
                    if not -.004 < s < long + .004: continue
                    key = (min(i, k), max(i, k))
                    if key not in new: new[key] = len(P); P.append(P[i] + (P[k] - P[i]) * t); U.append(tuple(np.array(U[i]) + (np.array(U[k]) - np.array(U[i])) * t)); at.append(at[i] + (at[k] - at[i]) * t)
                    ring.append(new[key]); cuts.append(new[key])
            if len(cuts) == 2 and abs(ring.index(cuts[0]) - ring.index(cuts[1])) not in (1, len(ring) - 1):
                m, n = sorted(ring.index(c) for c in cuts); out.append([ring[m:n + 1], ring[n:] + ring[:m + 1]]); low.update(cuts)
            else:
                out.append([ring])
                if len(cuts) == 2: low.update(cuts)
        G = []
        for f in (f for fs in out for f in fs):  # a face beside a cut gets the new point too, so that no crack opens
            ring = []
            for i, k in zip(f, f[1:] + f[:1]): ring.append(i); c = new.get((min(i, k), max(i, k))); ring += [c] if c is not None and c not in f else []
            G.append(ring)
    key = [tuple(np.round(v, 5)) for v in P]; sides = {}  # where only one side of the edge down the back was cut, the other gets the point too
    for f in G:
        for i, k in zip(f, f[1:] + f[:1]): e = tuple(sorted((key[i], key[k]))); sides[e] = sides.get(e, 0) + 1
    loose = sorted({v for e, m in sides.items() if m == 1 for v in e})
    for g, f in enumerate(G):
        ring = []
        for i, k in zip(f, f[1:] + f[:1]):
            ring.append(i); p, d = P[i], P[k] - P[i]
            if sides[tuple(sorted((key[i], key[k])))] > 1: continue
            for t, v in sorted((float((np.array(v) - p) @ d / (d @ d)), v) for v in loose if v not in (key[i], key[k])):
                if 0 < t < 1 and np.linalg.norm(p + d * t - v) < 3e-5: ring.append(len(P)); P.append(np.array(v)); U.append(tuple(np.array(U[i]) + (np.array(U[k]) - np.array(U[i])) * t))
        G[g] = ring
    V = np.array(P); n = np.zeros_like(V)
    for f in G: c = V[f]; n[f] += sum(np.cross(c[k] - c[0], c[k + 1] - c[0]) for k in range(1, len(f) - 1))
    same = {}; key = [tuple(np.round(v, 5)) for v in V]
    for i, k in enumerate(key): same[k] = same.get(k, 0) + n[i]
    sink = {key[i] for i in low}
    for i, k in enumerate(key):
        V[i] = k  # the same on both sides of the edge, to the last digit
        if k in sink: V[i] = V[i] - same[k] / max(np.linalg.norm(same[k]), 1e-12) * deep
    return [tuple(v) for v in V], G, U


def hold(co, w, col):
    """Which joints carry hips and thighs: the crotch and the belt stay with the hips, and the fold runs from the crotch up to the side of the belt."""
    x, z = np.abs(co[:, 0]), co[:, 2]; far = np.interp(z, [.76, .83, 1.], [-.06, .0, .045]); t = np.clip((x - far) / np.interp(z, [.76, .83, 1.], [.06, .060, .10]), 0, 1); t = t * t * (3 - 2 * t) * (1 - step(z, .925, 1.025)); on = step(z, .72, .78); w = w.copy(); legs = np.zeros_like(w)
    legs[:, col['hips']] = 1 - t; left = co[:, 0] > 0; legs[left, col['thighL']] = t[left]; legs[~left, col['thighR']] = t[~left]
    rest = w.copy()  # above the fold only what the thighs pulled goes over to the hips
    for n in 'LR': rest[:, col['hips']] += rest[:, col['thigh' + n]]; rest[:, col['thigh' + n]] = 0
    k = step(z, 1.02, 1.05)[:, None]; legs = legs * (1 - k) + rest * k; return w * (1 - on[:, None]) + legs * on[:, None]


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
    if name == 'leg': AXIS.append(line)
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
    if name == 'leg': under = lambda a, z: .006 - .030 * float(step(z, .715, .74)) - .016 * float(step(inside(np.array(a), np.array(z), guard, span), -.002, .022))  # it ends under the skin of the thighs; behind the guard the knee has room to bend
    else: under = lambda a, z: .007 * float(step(z, 1.052, 1.055) * (1 - step(z, 1.101, 1.104))) - .003 - .012 * (z < 1.051 or z > 1.105)
    skin = .006 if name == 'leg' else .002; bare = slice(None, None, 2 if name == 'leg' else 1); rows, across = zs[::4 if name == 'leg' else 1], A[bare]; rows = rows[rows < .745]  # the plates carry the detail, so the undersuit can be coarser
    if name == 'belt': rows = np.array([1.050, 1.0522, 1.0545, 1.056, 1.078, 1.100, 1.1015, 1.1035, 1.106])
    return join(weave([[at(a, z, under(a, z)) for a in across] for z in rows], name, rows, len(across) - 1), shells(name, lambda a, z, up: at(a, z, up + skin)))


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
