"""The suit above the belt, after the character sheet: a black undersuit painted on the sculpted body, and every plate of the
armour as a real, bevelled plate over it, traced from the sheet's front, back and side views and drawn in a picture of its own.
X (to his left), Y (-ahead), Z (up) say, in metres on the sculpted body, where every texel lies."""
import numpy as np

step = lambda v, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
WHITE, GOLD, DARK, PLATE, STEEL, GREY, TAN, BRONZE, BLUE, CHAMP = [np.array(c) for c in ((.665, .66, .676), (.62, .45, .285), (.032, .032, .037), (.066, .066, .075), (.120, .121, .132), (.40, .40, .425), (.66, .50, .335), (.62, .565, .51), (.08, .27, .78), (.75, .705, .655))]
SIZE, FINE = 1024, 2  # the picture is laid out on SIZE squared, and drawn FINE times larger
ARM = np.array([[.170, .023, 1.395], [.287, .051, 1.199], [.381, -.076, .990], [.425, -.118, .898]])  # his left shoulder, elbow, wrist and knuckles
CORE = 1.366

# Every chart is a little map: its picture lies at (left, bottom, wide, high) and shows u and v from .. to.
# front, back: u is |x| and v is z. pad: u ahead, v up, in radians about the shoulder. gauntlet, arm: u round the limb (0 the outer side,
# + ahead), v from its upper joint to its lower. hand: u to the index finger, v from wrist to knuckles. core: from its middle.
TILES = {'front': ((4, 256, 336, 764), (0, .20), (.99, 1.53)), 'back': ((344, 256, 336, 764), (0, .20), (1.07, 1.55)), 'pad': ((684, 684, 336, 336), (-1.5, 1.5), (-1.5, 1.5)), 'gauntlet': ((700, 256, 300, 424), (-1., 1.), (-.30, 1.14)),
         'core': ((4, 4, 248, 248), (-.066, .066), (-.066, .066)), 'hand': ((256, 4, 150, 248), (-.048, .048), (0, 1.22)), 'arm': ((410, 4, 320, 248), (-1., 1.), (0, 1.12)),
         'collar': ((734, 4, 286, 248), (-1., 1.), (0, 1.5))}  # collar: u round the neck from his middle at the back, v up it, and above 1.1 its lining
SCALE = {'front': (1, 1), 'back': (1, 1), 'pad': (.092, .092), 'gauntlet': (.135, .268), 'core': (1, 1), 'hand': (1, .10), 'arm': (.16, .23), 'collar': (.19, .062)}  # metres for one step of u and v
ring = lambda r, n=40: [(r * np.sin(t), r * np.cos(t)) for t in np.linspace(0, 2 * np.pi, n, endpoint=False)]
# The outlines are traced in the pixels of the reference picture (suit.png), each view with its own way back onto him:
wide = lambda x, y: min(.188, x + .28 * max(0, x - .05)) if y < 845 else x  # his chest is broader than the picture's
front = lambda *p: [(wide((x - 157) * .00118, y), CORE - (y - 800) * (.00116 if y < 800 else .00108)) for x, y in p]                      # the close-up of the chest
back = lambda *p: [(min(max(0, x - 918) * .0017, np.interp(y, [800, 850, 880, 900, 920, 970], [.172, .165, .148, .137, .129, .127])), 1.449 - (y - 748) * .0016) for x, y in p]                                             # the close-up of the back
turned = lambda a, *p: [(a * u, v) for u, v in p][::int(a)]                                                                         # and the same on the other side of the middle
arm = lambda *p: [(-np.arcsin(np.clip((x - 795) / 30, -.98, .98)) / np.pi, (y - 64) / 101 + .06) for x, y in p]  # a little lower than drawn, clear of the dome
def gauntlet(*p):
    out = []
    for x, y in p: a, b = x - 797, y - 165; v = (b * 88 - a * 29) / 8593; out.append((-np.arcsin(np.clip((a * 88 + b * 29) / 92.7 / np.interp(v, [0, .4, 1], [25, 23, 15]), -.98, .98)) / np.pi, v))
    return [(min(.12 + (u if abs(u) < .25 else .25 + (u - .25) * 1.9 if u > 0 else -.25 + (u + .25) * 2.2), .80), v) for u, v in out]  # turned a little ahead, and wrapped well round the arm
tip = lambda u: ([(u - .0102, 1.03), (u - .007, 1.15), (u + .007, 1.15), (u + .0102, 1.03), (u + .0065, .93), (u - .0065, .93)], WHITE, .0135, 2.0)
pad = lambda *p: [((395 - x) / (325 if x < 395 else 155) * 1.2, (275 - y) / 205 * (.84 if y < 275 else 1.18)) for x, y in p]                                    # the close-up of the shoulder, in radians about its middle
def grow(line, by):
    """An outline made `by` pixels wider all round."""
    q = np.array(line, float); e = np.roll(q, -1, 0) - q; e /= np.linalg.norm(e, axis=1, keepdims=True); t = np.sign(np.sum(q[:, 0] * np.roll(q[:, 1], -1) - np.roll(q[:, 0], -1) * q[:, 1])); n = np.stack([e[:, 1], -e[:, 0]], 1) * t; m = n + np.roll(n, 1, 0)
    return [tuple(a) for a in q + by * m / np.maximum((m * m).sum(1, keepdims=True) / 2, .8)]
link = lambda a, b, w, finish=PLATE, up=.011: (back((918, a), (918 + w, a), (918 + w * .82, b), (918, b)), finish, up, 0)
# outline, finish, metres above the body, how many millimetres of gold run round it. An outline that begins and ends at u 0 is half a plate.
PLATES = {
    'front': [
        (front((169, 744), (172, 733), (195, 725), (222, 717), (230, 722), (214, 737), (196, 745), (184, 752)), STEEL, .0120, 0), (front((184, 755), (194, 746), (211, 739), (227, 754), (203, 769)), CHAMP, .013, 2.4),
        (front((213, 738), (222, 735), (232, 725), (239, 731), (261, 738), (256, 744), (227, 752)), TAN, .015, 0), (front((260, 743), (263, 738), (272, 739), (267, 746), (262, 750), (253, 749)), TAN, .012, 0),
        (front((204, 771), (228, 757), (250, 752), (277, 773), (222, 795), (214, 789)), CHAMP, .014, 2.4), (front((253, 751), (262, 751), (281, 771), (303, 804), (297, 803), (277, 776), (279, 771)), TAN, .013, 0),
        (front((205, 788), (224, 799), (219, 812), (206, 838), (192, 857), (181, 841), (196, 826), (204, 808)), WHITE, .013, 2),
        (front((229, 800), (264, 784), (277, 780), (302, 806), (301, 828), (290, 846), (268, 858), (238, 864), (200, 859), (206, 845), (228, 811)), PLATE * 1.35, .0105, 0), (front((262, 854), (270, 847), (274, 850), (266, 857)), TAN, .0115, 0),
        (front((157, 851), (175, 851), (169, 862), (164, 880), (163, 897), (157, 900)), STEEL, .012, 0), (front((179, 852), (188, 862), (180, 876), (170, 893), (164, 898), (165, 880), (170, 863)), WHITE, .015, 0), (front((190, 862), (198, 859), (199, 862), (186, 878), (173, 892), (182, 877)), TAN, .010, 0),
        (front((207, 865), (239, 868), (236, 884), (226, 902), (190, 885)), PLATE, .0095, 0), (front((159, 903), (182, 889), (214, 900), (222, 913), (206, 932), (201, 958), (159, 963)), PLATE, .0125, 0), (front((159, 968), (198, 963), (193, 985), (187, 996), (186, 1017), (159, 1022)), PLATE, .0125, 0), (front((159, 1027), (186, 1022), (187, 1048), (194, 1070), (188, 1078), (159, 1082)), PLATE, .0125, 0),
        # and the V below it, down to the buckle
        (front((159, 1087), (187, 1083), (182, 1112), (173, 1136), (159, 1141)), PLATE, .0120, 0), (front((198, 1080), (209, 1060), (230, 1062), (226, 1086), (202, 1116), (180, 1136), (188, 1108)), STEEL, .0125, 0), (front((235, 1051), (272, 1049), (270, 1061), (233, 1066)), PLATE, .0100, 0),
        # the bars down his ribs
        (front(*grow([(234, 900), (252, 875), (280, 862), (286, 854), (291, 867), (281, 882), (262, 890), (240, 908)], 2.4)), BRONZE, .016, 4), (front((254, 900), (271, 888), (274, 893), (262, 904)), STEEL, .0125, 0), (front(*grow([(265, 917), (285, 901), (289, 905), (283, 915), (265, 928)], 2.2)), TAN, .012, 0),
        (front(*grow([(209, 940), (232, 915), (240, 923), (255, 916), (261, 921), (256, 931), (238, 946), (228, 954), (221, 981), (216, 979), (201, 987)], 3.0)), WHITE * .9, .015, 4), (front(*grow([(200, 991), (216, 982), (220, 992), (211, 1004), (208, 1050), (197, 1072), (192, 1048), (196, 1002)], 2.6)), WHITE * .95, .013, 4),
        (front((232, 960), (262, 931), (285, 942), (279, 967), (243, 985), (227, 989)), PLATE, .0105, 0), (front((225, 994), (243, 990), (277, 973), (271, 1044), (213, 1046), (216, 1012)), PLATE, .0105, 0),
        (front((232, 716), (240, 701), (241, 684), (247, 683), (277, 698), (280, 707), (263, 723), (257, 714), (239, 706)), WHITE, .010, 3.2), (front((234, 717), (240, 709), (256, 717), (258, 724), (250, 733), (236, 726)), DARK, .009, 0), (front((272, 716), (280, 710), (301, 719), (302, 726), (270, 722)), STEEL, .0120, 0)],
    'back': [
        (back((918, 714), (928, 714), (927, 734), (918, 735)), WHITE * .84, .014, 1.4), (back((930, 713), (935, 711), (940, 725), (931, 741), (929, 735)), TAN, .012, 0),
        (back((938, 708), (943, 701), (952, 699), (958, 702), (971, 713), (958, 714), (947, 724)), WHITE * .84, .015, 2.8), (back((940, 729), (954, 725), (968, 732), (949, 742)), STEEL, .009, 0), (back((957, 720), (967, 717), (986, 724), (977, 731), (971, 731)), STEEL, .0125, 0), (back((978, 733), (988, 724), (999, 728), (993, 738)), GREY, .012, 2.2),
        (back((950, 748), (966, 738), (976, 734), (991, 740), (993, 746), (978, 760), (957, 773), (953, 768)), WHITE * .84, .017, 2.8), (back((944, 760), (949, 753), (955, 772), (952, 775)), TAN, .011, 0),
        (back((941, 822), (950, 810), (954, 796), (951, 787), (958, 776), (979, 762), (994, 750), (1006, 754), (998, 765), (990, 776), (987, 790), (967, 807), (960, 828), (949, 836)), WHITE * .84, .019, 0), (back((1007, 756), (1011, 773), (990, 792), (989, 778), (999, 766)), TAN, .015, 0),
        (back((989, 794), (972, 815), (962, 835), (949, 841), (940, 826), (949, 837), (961, 829), (968, 808), (987, 791)), TAN, .014, 0), (back((944, 838), (949, 843), (957, 839), (954, 850), (947, 873), (941, 882), (935, 870), (942, 850)), WHITE * .9, .014, 2),
        (back((987, 861), (1011, 836), (1014, 842), (1008, 858), (1000, 871), (990, 884), (973, 897), (976, 886)), GREY * 1.35, .014, 2.8), (back((967, 907), (977, 899), (991, 887), (994, 893), (984, 911), (973, 928), (960, 935)), GREY * 1.35, .013, 2.8), (back((958, 938), (970, 932), (968, 943), (963, 949), (956, 946)), GREY, .010, 0), (back((951, 956), (957, 952), (964, 953), (970, 949), (966, 965), (951, 977)), GREY, .011, 1.6),
        (back((969, 829), (985, 810), (1012, 792), (1019, 805), (985, 824)), STEEL, .0125, 0), (back((965, 839), (985, 829), (1018, 810), (1016, 830), (985, 857), (974, 884), (960, 894), (949, 882), (957, 858)), PLATE, .0110, 0), (back((980, 918), (997, 893), (1011, 880), (1009, 906), (993, 935), (977, 945)), PLATE, .0095, 0), (back((973, 968), (977, 950), (990, 940), (998, 948), (1000, 968)), PLATE, .0110, 0),
        (back((937, 890), (946, 887), (965, 903), (957, 930), (950, 950), (937, 950), (934, 920)), PLATE, .0095, 0), (back((935, 954), (948, 955), (947, 978), (934, 978)), PLATE, .0095, 0),
        (back((935, 804), (941, 801), (940, 814), (935, 821), (932, 812)), DARK, .009, 0), (back((932, 829), (938, 825), (941, 834), (935, 852), (930, 846)), DARK, .009, 0),
        # the spine
        (back((918, 743), (936, 745), (946, 760), (942, 784), (935, 803), (931, 845), (928, 900), (925.5, 985), (918, 985)), STEEL * 1.35, .0110, 0),
        link(748, 769, 10, STEEL * 1.3, .0150), link(772, 787, 9, DARK, .0150), link(789, 806, 9.5, GREY, .0165), link(809, 879, 7.5, STEEL, .0150), link(882, 909, 6.8, STEEL, .0150)],
    'pad': [([(u * 1.05, v * 1.05) for u, v in pad((290, 68), (400, 75), (482, 115), (532, 170), (550, 260), (540, 345), (505, 432), (472, 482), (352, 470), (265, 428), (185, 392), (106, 340), (70, 262), (92, 190), (142, 135), (210, 88))], GOLD, .0085, 0),
            (pad((292, 80), (398, 87), (472, 124), (518, 178), (536, 262), (520, 360), (462, 440), (360, 436), (280, 400), (190, 350), (118, 285), (110, 210), (150, 150), (215, 100)), DARK, .0095, 0),
            # the silver band, plate by plate, with the gold between them
            (pad((80, 260), (100, 196), (140, 148), (172, 164), (152, 208), (156, 258), (114, 322)), WHITE, .0145, 0), (pad((120, 330), (162, 266), (232, 306), (262, 330), (212, 392), (186, 382)), WHITE, .0150, 0),
            (pad((222, 398), (272, 334), (330, 362), (366, 402), (356, 458), (268, 418)), WHITE, .0145, 0), (pad((366, 460), (374, 416), (452, 420), (468, 440), (464, 470)), TAN, .0145, 0),
            (pad((476, 462), (466, 412), (494, 342), (536, 336), (530, 350), (500, 426)), WHITE, .0145, 0), (pad((497, 332), (508, 262), (492, 196), (524, 182), (540, 262), (536, 326)), WHITE, .0145, 0),
            (pad((108, 322), (154, 250), (166, 260), (122, 338)), TAN, .0165, 0), (pad((209, 398), (262, 328), (277, 334), (224, 410)), TAN, .0165, 0), (pad((488, 350), (493, 330), (542, 322), (540, 344)), TAN, .0165, 0),
            # black facets round the light
            (pad((162, 206), (184, 166), (226, 112), (286, 114), (322, 152), (318, 190), (372, 262), (404, 340), (388, 400), (336, 354), (240, 300), (166, 256)), STEEL * .80, .0150, 0), (pad((236, 104), (300, 90), (394, 97), (462, 130), (496, 180), (450, 186), (424, 156), (384, 148), (336, 144), (296, 106)), STEEL, .0155, 0),
            (pad((444, 196), (484, 198), (499, 262), (486, 340), (458, 404), (454, 350), (442, 262)), STEEL * .80, .0150, 0), (pad((398, 402), (412, 352), (450, 352), (454, 408)), STEEL * .55, .0135, 0)],
    'gauntlet': [(gauntlet((808, 159), (803, 184), (804, 214), (788, 238), (776, 253), (758, 252), (764, 222), (767, 190), (785, 171)), PLATE, .0060, 0),
                 (gauntlet((764, 200), (759, 224), (752, 249), (763, 252), (771, 227), (779, 208), (772, 200)), WHITE * .9, .0100, 2.4),
                 (gauntlet((809, 146), (800, 158), (772, 177), (766, 190), (763, 211), (769, 221), (779, 201), (787, 187), (798, 177), (802, 179), (808, 166)), WHITE, .0150, 2.4),
                 (gauntlet((811, 148), (817, 170), (819, 190), (803, 216), (800, 212), (804, 196), (803, 183), (810, 170)), WHITE, .0150, 2.4), (gauntlet((804, 219), (789, 230), (775, 251), (781, 265), (791, 252), (797, 237), (807, 225)), WHITE * .9, .0100, 3.0), (gauntlet((798, 186), (793, 191), (790, 201), (795, 206), (802, 199), (802, 189)), WHITE * .85, .0095, 0),
                 ([(-.52, .34), (-.68, .34), (-.74, .58), (-.66, .84), (-.48, .84), (-.56, .60)], STEEL, .0085, 1.4),
                 ([(-.56, .93), (-.30, .905), (-.08, .94), (.12, .93), (.34, .90), (.74, .92), (.76, 1.02), (.44, 1.035), (.14, .995), (-.16, 1.045), (-.56, 1.035)], WHITE, .0130, 2.2), ([(-.95, 1.05), (.95, 1.05), (.95, 1.10), (-.95, 1.10)], PLATE, .009, 0),
                 ([(.76, .20), (.96, .26), (.98, .84), (.76, .90), (.72, .84), (.74, .62), (.82, .44)], PLATE, .0060, 0), ([(-.76, .26), (-.97, .28), (-.98, .84), (-.70, .90), (-.68, .84), (-.78, .60)], PLATE, .0050, 0)],
    'core': [(ring(.0560, 48), np.array([.23, .26, .33]), .013, 0), (ring(.0425), DARK, .011, 0)],
    'hand': [([(.043, .12), (.047, .5), (.043, .90), (-.043, .90), (-.047, .5), (-.038, .10)], PLATE, .0035, 0), ([(.030, .01), (.036, .10), (.030, .165), (.006, .19), (-.024, .165), (-.034, .09), (-.028, .01)], WHITE, .0125, 1.6),
             ([(.020, .21), (.036, .20), (.045, .42), (.043, .62), (.034, .87), (.020, .84), (.0125, .62), (.013, .38)], WHITE, .0120, .9), ([(.009, .27), (-.002, .22), (-.014, .27), (-.0195, .46), (-.018, .72), (-.008, .87), (.004, .87), (.0105, .72), (.0105, .46)], WHITE, .0120, .9),
             ([(-.022, .26), (-.034, .24), (-.045, .42), (-.047, .64), (-.041, .82), (-.030, .87), (-.021, .74), (-.0215, .46)], WHITE * .92, .0105, 1.7)] + [tip(u) for u in (-.033, -.011, .011, .033)],
    'arm': [(arm((789, 112), (797, 102), (809, 94), (814, 113), (809, 138), (803, 145), (799, 141), (791, 122)), WHITE, .0110, 2.4), ([(.12, .87), (.04, .84), (-.03, .90), (.0, .97), (.09, .96)], STEEL, .0120, 0),
            # deltoid, biceps, and the muscle between them and the triceps
            ([(.05, .10), (.62, .10), (.70, .24), (.46, .31), (.18, .41), (.09, .34)], PLATE, .0060, 0), ([(-.08, .10), (-.62, .10), (-.66, .24), (-.42, .27), (-.20, .32), (-.10, .24)], PLATE, .0060, 0),
            ([(.49, .345), (.70, .28), (.80, .38), (.79, .54), (.52, .53)], PLATE, .0100, 0), ([(.53, .565), (.79, .575), (.77, .76), (.60, .86), (.50, .82), (.47, .70)], PLATE, .0100, 0),
            ([(.13, .46), (.44, .35), (.48, .54), (.42, .70), (.46, .86), (.28, .92), (.15, .80), (.09, .64)], PLATE, .0100, 0),
            ([(-.25, .36), (-.44, .31), (-.52, .62), (-.44, .74), (-.24, .72), (-.21, .64), (-.24, .50)], PLATE, .0110, 0), ([(-.47, .31), (-.74, .36), (-.74, .72), (-.56, .78), (-.48, .74), (-.55, .62)], PLATE, .0095, 0),
            ([(.78, .42), (.96, .46), (.96, .72), (.78, .76)], PLATE, .0070, 0), ([(-.78, .40), (-.96, .46), (-.96, .72), (-.78, .74)], PLATE, .0070, 0),
            ([(-.40, .77), (-.55, .81), (-.62, .88), (-.58, .92), (-.36, .90), (-.32, .82)], STEEL, .0125, 0), ([(-.36, .93), (-.60, .945), (-.66, 1.02), (-.56, 1.10), (-.38, 1.09), (-.30, 1.02)], STEEL, .0140, 0), ([(-.08, .82), (-.26, .77), (-.28, .90), (-.14, .95), (-.05, .92)], PLATE, .0095, 0)],
    'collar': [([(-1.1, -.1), (1.1, -.1), (1.1, .80), (-1.1, .80)], PLATE * .9, 0, 0), ([(-1.1, .80), (1.1, .80), (1.1, 1.08), (-1.1, 1.08)], PLATE * 1.15, 0, 0), ([(-1.1, 1.08), (1.1, 1.08), (1.1, 1.6), (-1.1, 1.6)], DARK, 0, 0)],
}
spot = lambda y, w, h: [(-w * .0017, 1.449 - (y - h - 748) * .0016), (w * .0017, 1.449 - (y - h - 748) * .0016), (w * .0016, 1.449 - (y + h - 748) * .0016), (-w * .0016, 1.449 - (y + h - 748) * .0016)]
LIGHTS = {'front': [[(-.0055, 1.297), (.0055, 1.297), (.004, 1.289), (-.004, 1.289)], front((240, 725), (244, 721), (249, 726), (246, 729))],
          'back': [spot(779.5, 5, 5), spot(816, 2, 5), spot(844, 3.2, 3), spot(871, 2.4, 5), spot(900.5, 2.8, 5.5), back((937, 812), (939, 804), (939.5, 806), (938.5, 814)), back((933.5, 843), (936, 832), (937.5, 833), (935, 846))],
          'pad': [pad((334, 158), (352, 152), (384, 156), (414, 164), (436, 200), (432, 258), (443, 338), (423, 343), (402, 286), (380, 236), (340, 190)), pad((424, 366), (439, 366), (441, 390), (433, 402), (425, 390))],
          'gauntlet': [gauntlet(*grow([(790.5, 189), (793.5, 190), (788.5, 200), (789, 204), (782, 218), (773.5, 240), (771.5, 248), (767.5, 248), (767, 243), (776, 218), (784, 202)], 1.1)), gauntlet((804, 171), (810, 170), (805, 178.5), (802, 178.5))],
          'hand': [[(.024, .275), (.032, .27), (.036, .42), (.034, .62), (.029, .78), (.023, .76), (.0205, .60), (.0205, .42)], [(-.006, .72), (-.0015, .71), (-.002, .81), (-.0065, .80)]], 'arm': [arm((795.5, 111), (801, 117), (804.4, 124), (804.4, 135), (802.3, 136), (800.8, 126.5), (798, 120.5), (794.4, 114.5))]}
SCORES = {'collar': [[(a * .58, -.05), (a * .50, .80)] for a in (1, -1)], 'front': [front((206, 868), (214, 893)), front((207, 844), (262, 834), (300, 808)), front((262, 834), (242, 861))],
          'back': [back((960, 879), (985, 846), (1008, 824)), back((968, 860), (1000, 836)), back((985, 933), (1003, 900)), back((984, 968), (988, 944)), back((940, 912), (960, 912)), back((941, 936), (955, 930)), back((918, 928), (927, 928)), back((918, 946), (927, 946)), back((918, 964), (926, 964)), back((931, 808), (938, 802)), back((918, 831), (925, 831)), back((918, 856), (925, 856))],
          'gauntlet': [gauntlet((768, 213), (776, 213)), [(-.32, .91), (-.34, 1.04)], [(.42, .905), (.43, 1.03)], [(-.3, 1.045), (-.3, 1.10)], [(.3, 1.045), (.3, 1.10)]],
          'hand': [[(.011, .21), (.0115, .90)], [(-.0205, .24), (-.0195, .90)]], 'arm': [[(.12, .60), (.30, .56), (.46, .60)], [(.30, .56), (.32, .90)], [(.60, .30), (.62, .53)], [(-.24, .52), (-.50, .50)], [(-.50, .58), (-.74, .56)], [(.63, .57), (.62, .84)], [(-.36, 1.0), (-.48, 1.03), (-.62, 1.0)]]}
FOLDS = {'front': [front((218, 794), (240, 762), (252, 752)), front((203, 768), (216, 748)), front((232, 726), (234, 751)), front((205, 790), (212, 812), (196, 838), (190, 855)), front((230, 809), (264, 795), (277, 782)), front((180, 853), (172, 874), (165, 897)), front((236, 903), (254, 884), (289, 864)), front((205, 984), (218, 946), (238, 926)), front((198, 996), (206, 1000), (200, 1050)), front((267, 922), (287, 904)), front((240, 684), (246, 697), (279, 704)), front((157, 852), (158, 899)),
                   front((160, 918), (184, 906), (216, 906)), front((160, 978), (197, 974)), front((160, 1037), (186, 1033)), front((184, 1086), (168, 1100), (164, 1138)), front((230, 1066), (204, 1094), (184, 1132)), front((236, 972), (268, 950)), front((224, 1030), (240, 1006), (274, 990))],
         'back': [back((954, 797), (980, 769), (1000, 753)), back((955, 798), (966, 806), (950, 834)), back((953, 750), (964, 760), (990, 744)), back((991, 777), (1010, 772)), back((939, 708), (950, 710), (966, 711)), back((942, 880), (950, 842)), back((975, 893), (1000, 862), (1012, 838)), back((962, 933), (980, 906), (992, 889)), back((989, 793), (965, 822), (948, 839)), back((968, 880), (985, 848), (1016, 815)), back((980, 940), (1008, 890)), back((929, 746), (932, 790), (928, 850), (924, 985)), back((918, 715), (919, 734)), back((952, 975), (966, 952))],
         'pad': [pad((160, 160), (118, 220), (124, 300)), pad((150, 290), (196, 330), (206, 385)), pad((262, 345), (300, 386), (350, 425)), pad((512, 340), (486, 400), (484, 450)), pad((508, 200), (522, 262), (514, 330)), pad((226, 116), (250, 210), (330, 345)), pad((250, 210), (318, 180)), pad((250, 210), (168, 250)), pad((300, 92), (380, 124), (490, 176)), pad((464, 198), (470, 280), (456, 400))],
         'gauntlet': [gauntlet((806, 160), (780, 184), (770, 200), (767, 222), (759, 249)), gauntlet((812, 164), (812, 186), (802, 213)), gauntlet((805, 221), (793, 234), (779, 257)), gauntlet((797, 188), (797, 204)), gauntlet((800, 190), (790, 215), (773, 252)), [(-.10, .94), (-.12, 1.03)], [(.24, .92), (.22, 1.0)], [(.66, .10), (.44, .30), (.56, .54)], [(.30, -.02), (.44, .30)], [(.22, .30), (.44, .30)], [(.58, .62), (.55, .88)], [(-.30, .05), (-.36, .34), (-.24, .52)]],
         'hand': [[(.006, .33), (-.003, .36), (-.014, .32)], [(-.004, .37), (-.004, .85)], [(-.034, .27), (-.034, .5), (-.032, .84)], [(.012, .02), (.006, .17)], [(-.012, .02), (-.02, .16)]], 'arm': [arm((798, 104), (802, 118), (803, 143)), [(.12, .52), (.28, .74), (.44, .80)], [(.14, .20), (.40, .26), (.66, .18)], [(-.12, .18), (-.38, .22), (-.62, .16)], [(.54, .40), (.78, .46)], [(.50, .68), (.76, .66)], [(-.24, .52), (-.36, .46), (-.48, .62)], [(.05, .85), (.05, .95)], [(-.46, .78), (-.46, .92)], [(-.36, 1.0), (-.48, 1.03), (-.62, 1.0)]]}


def whole(line): return list(line) + [(-u, v) for u, v in line[::-1] if u] if line[0][0] == 0 == line[-1][0] else list(line)


def far(u, v, line, shut=True):
    """Metres to a line, or to an outline and then more than 0 within it."""
    best = np.full(u.shape, 9.); hit = np.zeros(u.shape, bool); line = [tuple(p) for p in line]
    for (x0, y0), (x1, y1) in zip(line, line[1:] + line[:1] if shut else line[1:]):
        dx, dy = x1 - x0, y1 - y0; t = np.clip(((u - x0) * dx + (v - y0) * dy) / max(dx * dx + dy * dy, 1e-12), 0, 1); best = np.minimum(best, np.hypot(u - x0 - t * dx, v - y0 - t * dy))
        if dy: hit ^= ((y0 > v) != (y1 > v)) & (u < x0 + (v - y0) / dy * dx)
    return np.where(hit, best, -best) if shut else best


def glass(u, v):
    """The core in his chest: a white heart, two bright rings, and spokes that part the blue between them."""
    d = np.hypot(u, v); turned = np.arctan2(u, v); ringed = lambda at_, half: step(half + .0005 - abs(d - at_), 0, .0008); spoke = lambda n, shift=0: step(abs(np.sin((turned + shift) * n / 2)) * d, .0010, .0004)
    c = np.array([.03, .15, .52]) * (1 + .6 * np.exp(-(d / .022) ** 2))[..., None]; cyan, pale = np.array([.22, .66, 1.]), np.array([.88, .98, 1.])
    for on, tint in ((spoke(12) * (d > .0215) * (d < .0335), np.array([.01, .07, .30])), (ringed(.0275, .0035) * step(np.cos(turned * 6 + .5), .2, .4) * .55, cyan), (np.exp(-(d / .0165) ** 4) * .75, cyan), (np.exp(-(d / .021) ** 4) * .55, np.array([.55, .90, 1.])), (np.exp(-(d / .0125) ** 3), np.array([1., 1., 1.])), (ringed(.0200, .0010), cyan * [1.5, 1.2, 1]), (spoke(4) * (d > .012) * (d < .0375) * .8, cyan), (ringed(.0345, .0011), pale), (ringed(.0385, .0006), cyan)): c = c * (1 - on[..., None]) + np.clip(tint, 0, 1) * on[..., None]
    return np.clip(c, 0, 1), step(.0395 - d, 0, .001)


def grain(shape, along, across, seed):
    """Soft noise from -1 to 1, drawn out along the rows by `along` texels and over them by `across`."""
    a = np.random.default_rng(seed).normal(size=shape); w, h = [np.fft.fftfreq(n) for n in shape[::-1]]
    a = np.fft.ifft2(np.fft.fft2(a) * np.exp(-2 * (np.pi * w * along) ** 2) * np.exp(-2 * (np.pi * h[:, None] * across) ** 2)).real; return np.clip(a / a.std() / 2.5, -1, 1)


def scratches(u, v, n, seed):
    """Fine lines that use has left, mostly along the brushing."""
    out = np.zeros(u.shape); rng = np.random.default_rng(seed); lo, hi = np.array([u.min(), v.min()]), np.array([u.max(), v.max()]); px = (hi[0] - lo[0]) / u.shape[1]
    for _ in range(n):
        a = lo + rng.random(2) * (hi - lo); t = rng.normal(0, .5) + (np.pi / 2 if rng.random() < .25 else 0); l = rng.uniform(.004, .022); k = np.arange(0, l, px * .7); q = (a + np.outer(k, [np.cos(t), np.sin(t)]) - lo) / (hi - lo) * [u.shape[1] - 1, u.shape[0] - 1]
        q = q[((q >= 0) & (q <= [u.shape[1] - 1, u.shape[0] - 1])).all(1)].astype(int); out[q[:, 1], q[:, 0]] = np.maximum(out[q[:, 1], q[:, 0]], rng.uniform(.3, 1))
    return out


def tile(name):
    """The picture of one chart: colour, metal, roughness, height and light."""
    (_, _, w, h), (u0, u1), (v0, v1) = TILES[name]; w, h = w * FINE, h * FINE; su, sv = SCALE[name]; u, v = np.meshgrid(np.linspace(u0, u1, w) * su, np.linspace(v0, v1, h) * sv); at = lambda line: [(p * su, q * sv) for p, q in line]
    c = DARK * np.ones((h, w, 1)); metal, rough, high, glow = np.full((h, w), .95), np.full((h, w), .45), np.zeros((h, w)), np.zeros((h, w, 3)); own = np.full((h, w), -1); seed = list(TILES).index(name)
    brush, cloud, marks = grain((h, w), 26, .6, seed), grain((h, w), 22, 22, seed + 9), scratches(u, v, 260, seed)
    def window(line, more=.014):  # the part of the picture that a line touches
        a, b = np.min(at(line), 0) - more, np.max(at(line), 0) + more; lo, hi = np.array([u[0, 0], v[0, 0]]), np.array([u[-1, -1], v[-1, -1]]); a, b = [np.clip((q - lo) / (hi - lo) * [w, h], 0, [w, h]).astype(int) for q in (a, b)]; return slice(a[1], b[1] + 1), slice(a[0], b[0] + 1)
    for n, (line, paint, up, rim) in enumerate(PLATES[name]):
        rim = rim * 1.75
        i = window(line); d = far(u[i], v[i], at(whole(line))); on = step(d, -.0018, -.0012); gold = (1 - step(d, rim * .001 - .0003, rim * .001 + .0003)) if rim else 0 * d; dark = paint.mean() < .15; Br, Cl, Ma = [a[i] for a in (brush, cloud, marks)]
        shade = (.80 + .20 * step(d, .0005, .010)) * (1 + .04 * Cl) * (1 - .60 * np.exp(-((d - rim * .001 - .0007) / .0006) ** 2) * (rim > 0))  # grime gathers along the edges
        shade = shade * (1 + .06 * Cl) if dark else shade * (1 + .018 * Br + .07 * Ma * (.4 + Br))
        shade = shade * (1 + .09 * np.sin(n * 2.4))  # every plate a tone of its own
        k = paint * shade[..., None] * (1 - gold[..., None]) + GOLD * ((.74 + .46 * step(d / (rim * .001 + 1e-6), .12, .30) * (1 - .62 * step(d / (rim * .001 + 1e-6), .45, .62))) * (1 + .03 * Br + .06 * Cl))[..., None] * gold[..., None]
        worn = np.exp(-((d - .0006) / .0007) ** 2) * (.5 + .5 * step(Cl + .6 * Br, -.2, .5)); k = k + (worn * (.10 if dark else .16) * np.where(gold > .5, 1.2, 1))[..., None] * (GOLD if rim else 1.)  # and is rubbed off the corners
        feel = (.58 + .03 * Cl + .14 * (name in ('pad', 'arm'))) if dark else .365 + .02 * Br - .05 * Ma + .05 * Cl + .10 * (1 - step(d, 0, .010)); feel = feel * (1 - gold) + (.30 + .02 * Br + .04 * Cl) * gold - .06 * worn
        shape = (0 * d) if dark else .012 * Br - .06 * Ma; shape = shape * (1 - gold) + 1.5 * np.sin(np.clip(d / (rim * .001 + 1e-6), 0, 1) * np.pi) * gold  # the rim stands above the plate
        if paint.mean() < .3: k = k + (np.exp(-((d - .0011) / .0007) ** 2) * (.19 + .12 * step(Cl, -.4, .8)))[..., None]; k = k * (1 - .45 * np.exp(-((d + .0004) / .0009) ** 2))[..., None]  # a thin worn edge beside a dark gap
        if dark and d.max() > .013:  # and a second line within, as every black panel of the picture has
            groove = np.exp(-((d - .0072) / .0006) ** 2) * step(np.sin(u[i] * 95 + v[i] * 60 + n * 2), -.55, -.35); k = k * (1 - .55 * groove[..., None]) + (.10 * np.exp(-((d - .0086) / .0006) ** 2) * (groove.max() > 0))[..., None]; shape = shape - .8 * groove
        k = np.clip(k, 0, 1); c[i] = c[i] * (1 - on[..., None]) + k * on[..., None]; rough[i] = rough[i] * (1 - on) + feel * on; high[i] = high[i] * (1 - on) + on * shape; metal[i] = metal[i] * (1 - on) + on * (.80 if dark else .97); own[i][d > -.0012] = n
    def under(line): q = np.mean([line[len(line) // 2], line[len(line) // 2 - 1]], 0); return own[int(np.clip((q[1] - v0) / (v1 - v0) * (h - 1), 0, h - 1)), int(np.clip((q[0] - u0) / (u1 - u0) * (w - 1), 0, w - 1))]
    bent = {}
    for line in FOLDS.get(name, []): bent.setdefault(under(line), []).append(line)
    for n, lines in bent.items():  # the plates are flat facets that meet along these lines
        if n < 0: continue
        i = window(PLATES[name][n][0]); here = own[i] == n; d = np.min([far(u[i], v[i], at(line), False) for line in lines], 0); fall = -(.24 if PLATES[name][n][1].mean() < .3 else .27 if name == 'gauntlet' else .17) * d * 1000 * FINE / 2; dy, dx = np.gradient(fall)
        tone = np.zeros(d.shape)
        for line in lines:
            q = np.array(at(line)); best = np.full(d.shape, 9.); side = np.zeros(d.shape)
            for a, b in zip(q, q[1:]):
                e = b - a; t = np.clip(((u[i] - a[0]) * e[0] + (v[i] - a[1]) * e[1]) / max(e @ e, 1e-12), 0, 1); r_ = np.hypot(u[i] - a[0] - t * e[0], v[i] - a[1] - t * e[1]); w_ = (e[0] * (v[i] - a[1]) - e[1] * (u[i] - a[0])) / np.linalg.norm(e); side = np.where(r_ < best, np.where(abs(w_) < r_ * .2, side, w_), side); best = np.minimum(best, r_)
            tone += step(side, -.0005, .0005) * 2 - 1
        dark = PLATES[name][n][1].mean() < .3; tone = np.clip(tone, -1.6, 1.6) * (.17 if dark else .16 if name == 'gauntlet' else .115)
        high[i] += here * fall; c[i] *= (1 + here * (tone + np.clip(-1.0 * dy + .4 * dx, -.12, .12) + (.45 if dark else .14) * np.exp(-(d / .0007) ** 2)))[..., None]
    for line in SCORES.get(name, []):
        i = window(line); d = far(u[i], v[i], at(line), False); here = (own[i] == under(line)) * 1.; cut = np.exp(-(d / .0007) ** 2) * here; lip = np.exp(-((d - .0017) / .0006) ** 2) * here; c[i] = c[i] * (1 - .78 * cut[..., None]) + .05 * lip[..., None]; high[i] -= 1.0 * cut; rough[i] += .15 * cut
    for line in LIGHTS.get(name, []):
        i = window(line); d = far(u[i], v[i], at(line)); frame = step(d, -.0026, -.0018); lit = step(d, -.0003, .0004)[..., None]; hot = BLUE + (np.array([.42, .84, 1]) - BLUE) * step(d / min(d.max(), .0095 if name == 'pad' else .0060), .15, .85)[..., None]
        halo = np.exp(-np.maximum(-d, 0) / .0030)[..., None] * (d < 0)[..., None] * .35 * np.array([.05, .20, .75]); glow[i] = np.maximum(glow[i], halo)  # it spills a little on what is round it
        c[i] = c[i] * (1 - .85 * frame[..., None]) * (1 - lit) + hot * .35 * lit; glow[i] = glow[i] * (1 - lit) + hot * lit; metal[i] *= 1 - lit[..., 0]; high[i] = high[i] * (1 - frame) - .8 * frame
    if name == 'core':
        g, on = glass(u, v); r = np.hypot(u, v); turned = np.arctan2(u, v); c = c * (1 - .6 * (np.exp(-((r - .0450) / .0006) ** 2) + step(np.cos(turned * 8 + np.pi), .985, .995) * (r > .043)).clip(0, 1))[..., None]
        on = on[..., None]; c = c * (1 - on) + g * .35 * on; glow = g * on; metal = metal * (1 - on[..., 0]); rough = rough * (1 - on[..., 0]) + .2 * on[..., 0]; high = high * (1 - on[..., 0])
    return np.clip(c, 0, 1), metal, np.clip(rough, .15, .9), high, glow


def sheet():
    """The one picture of all plates: colour, height, metal, roughness, light."""
    n = SIZE * FINE; c = DARK * np.ones((n, n, 1)); metal, rough, high, glow = np.full((n, n), .9), np.full((n, n), .45), np.zeros((n, n)), np.zeros((n, n, 3))
    for name, (box_, _, _) in TILES.items(): l, d, w, h = [FINE * a for a in box_]; i = slice(d, d + h), slice(l, l + w); c[i], metal[i], rough[i], high[i], glow[i] = tile(name)
    return c, high, metal, rough, glow


def lift(x, z, fore):
    """Metres that a painted plate stands out: none, for the plates are made by pieces()."""
    return 0 * x


def paint(art, X, Y, Z, armW, handW, fingerW, known, blur):
    """What shows between the plates: a black undersuit, with the sculptor's panel lines."""
    light = art.mean(2); flat = blur(light, 8); seam = step(flat - light, .03, .16); none = np.zeros(X.shape); lit = none
    ax = ARM[3] - ARM[2]; ax = ax / np.linalg.norm(ax); reach = np.stack([abs(X), Y, Z], 2) @ ax - ARM[3] @ ax; finger = step(fingerW, .5, .8) * (reach > 0)  # every finger is made of segments
    for a in (.020, .041, .060): seam = np.maximum(seam, finger * np.exp(-((reach - a) / .0016) ** 2)); lit = lit + finger * step(.0075 - abs(reach - a - .0105), 0, .001)
    # flat panels with grooves between them: every texel belongs to the nearest of some seeds strewn over him, the same on both sides
    at = np.stack([abs(X), Y, Z], 2)[known].astype('f'); small = handW[known] > .5; seeds = []; rng = np.random.default_rng(5)
    for q, hand in ((at[i], small[i]) for i in rng.permutation(len(at))[:30000]):
        if not seeds or np.min(np.sum(((np.array(seeds) - q) * [1, 1, .55]) ** 2, 1)) > (.015 if hand else .036) ** 2: seeds.append(q)
    seeds = np.array(seeds, 'f') * np.array([1, 1, .55], 'f'); at = at * np.array([1, 1, .55], 'f'); own, e = np.empty(len(at), int), np.empty(len(at), 'f')
    for i in range(0, len(at), 40000):
        d = ((at[i:i + 40000, None] - seeds) ** 2).sum(2); a = d.argpartition(1, 1)[:, :2]; b = np.take_along_axis(d, a, 1); a = np.where(b[:, :1] > b[:, 1:], a[:, ::-1], a); own[i:i + 40000] = a[:, 0]; e[i:i + 40000] = abs(b[:, 1] - b[:, 0]) / (2 * np.linalg.norm(seeds[a[:, 0]] - seeds[a[:, 1]], axis=1) + 1e-9)
    gap, bright, tone, raise_ = [np.zeros(X.shape) for _ in range(4)]; gap[known] = 1 - step(e, .0004, .0014); bright[known] = np.exp(-((e - .0026) / .0008) ** 2); tone[known] = rng.uniform(-1, 1, len(seeds))[own]; raise_[known] = step(e, .0002, .0022)
    fine = 1 - step(fingerW, .2, .6); gap, bright, tone, raise_ = gap * fine, bright * fine, tone * fine, raise_ * fine
    c = PLATE * .72 * (1 + .14 * tone - .70 * gap - .25 * seam + .85 * bright + 1.1 * lit)[..., None]
    return np.clip(c, 0, 1), none, none, none, .62 + .04 * tone + .08 * seam - .10 * lit, none + .70, blur(.45 * raise_ - .14 * seam, 1), none[..., None] * BLUE


# ---- plates ------------------------------------------------------------------------------------
def charts(tree, side):
    """For each chart: the point above the body at (u, v), over a surface smoothed as sheet metal is."""
    from mathutils import Vector
    unit = lambda a: a / np.linalg.norm(a); S, E, W, K = [p.copy() for p in ARM]; C = S + [.004, -.008, -.012]
    out = unit(np.array([.80, 0, .60])); fwd = np.array([0, -1., 0]); up = np.cross(out, fwd); up = up if up[2] > 0 else -up
    along = unit(K - W); idx = np.array([0, -.066, .024]); idx = unit(idx - along * (along @ idx)); back = np.cross(along, idx); back = back if back[0] > 0 else -back
    def round_(a, b):
        ax = unit(b - a); ahead = unit(fwd - ax * (ax @ fwd)); lat = np.cross(ax, ahead); lat = lat if lat[0] > 0 else -lat
        return lambda u, v: (a + (b - a) * v, lat * np.cos(u * np.pi) + ahead * np.sin(u * np.pi))
    def pad_(u, v): r = max(np.hypot(u, v), 1e-9); return C + fwd * .004 + out * .003 - np.array([0, 0, .005]), out * np.cos(r) + (fwd * u + up * v) * np.sin(r) / r
    result = {}; mirror_ = lambda name: name in ('front', 'back')
    for name, ray, least, slack in (('front', lambda u, v: (np.array([u, -.005, v]), fwd), .01, .0085), ('back', lambda u, v: (np.array([u, -.005, v]), -fwd), .01, .0045), ('pad', pad_, .070, .003), ('gauntlet', round_(E, W), .02, .004), ('arm', round_(S, E), .02, .0015),
                             ('hand', lambda u, v: (W + along * .105 * v + idx * u - back * .012, back), .012, .004), ('core', lambda u, v: (np.array([u, 0, CORE + v]), fwd), .05, .02)):
        (u0, u1), (v0, v1) = TILES[name][1:]; m = 47 if v0 > 1 else 33; n = 33; us, vs = np.linspace(u0, u1, n), np.linspace(v0, v1, m); r = np.full((m, n), np.nan)
        for i, v in enumerate(vs):
            for j, u in enumerate(us):
                o, d = ray(u, v); hit = tree.ray_cast(Vector((o[0] * side, o[1], o[2])), Vector((d[0] * side, d[1], d[2])), .2)
                if hit[0]: r[i, j] = hit[3]
        for i in range(1, m): r[i] = np.where(np.isnan(r[i]), r[i - 1], r[i])
        r[np.isnan(r)] = np.nanmedian(r); smooth = r.copy()
        for _ in range(30 if name == 'front' else 12 if mirror_(name) else 16 if name == 'pad' else 6): q = np.pad(smooth, 1, mode='edge'); smooth = (q[:-2, 1:-1] + q[2:, 1:-1] + q[1:-1, :-2] + q[1:-1, 2:] + 2 * smooth) / 6
        r = np.maximum(np.maximum(smooth, r - slack), least)
        if name == 'front': r += .004 * step(vs, 1.24, 1.30)[:, None]  # the black over his chest is broad and flat
        if name == 'front': r += .016 * np.exp(-((us[None] - .102) / .062) ** 2 - ((vs[:, None] - 1.346) / .042) ** 2) + .005 * np.exp(-((us[None] - .100) / .055) ** 2 - ((vs[:, None] - 1.318) / .020) ** 2)  # full pectorals, but the hood has to lie over their lower edge
        if name == 'pad':  # a shell close to his shoulder, not to its muscles
            r = np.clip(r + .004, .089, .098)
            for _ in range(24): q = np.pad(r, 1, mode='edge'); r = (q[:-2, 1:-1] + q[2:, 1:-1] + q[1:-1, :-2] + q[1:-1, 2:] + 2 * r) / 6
        if name == 'arm': r += .006 * np.exp(-((us[None] - .60) / .20) ** 2 - ((vs[:, None] - .58) / .22) ** 2) + .005 * np.exp(-((us[None] + .48) / .22) ** 2 - ((vs[:, None] - .50) / .20) ** 2)  # biceps and triceps
        if name == 'gauntlet': r = np.minimum(r, np.interp(vs, [-.2, 0, .2, .5, .8, 1.05], [.046, .055, .060, .051, .041, .0365])[:, None]) + (step(-vs, -.12, .16) * .003 + .003 * np.exp(-((vs - .22) / .22) ** 2))[:, None] * (1 - step(abs(us - .12), .55, .85))  # it flares at the elbow
        if name == 'core': r[:] = np.polyval(np.polyfit(vs, r.max(1), 1), vs)[:, None] - .003  # flat, though his chest is not
        def point(u, v, high=0., ray=ray, r=r, name=name, a=(u0, u1, v0, v1), m=m, mirror=v0 > 1):
            s = side * (np.sign(u) if mirror and u else 1); u = abs(u) if mirror else u
            y, x = np.clip((v - a[2]) / (a[3] - a[2]) * (m - 1), 0, m - 1.001), np.clip((u - a[0]) / (a[1] - a[0]) * (n - 1), 0, n - 1.001); i, j = int(y), int(x); y -= i; x -= j
            q = (r[i, j] * (1 - x) + r[i, j + 1] * x) * (1 - y) + (r[i + 1, j] * (1 - x) + r[i + 1, j + 1] * x) * y; o, d = ray(u, v); p = o + d * q
            if mirror:  # plates seen flat still stand out squarely from the slopes of him
                i, j = min(int(i + y + .5), m - 2), min(int(j + x + .5), n - 2); du = (r[i, j + 1] - r[i, max(j - 1, 0)]) / (a[1] - a[0]) * (n - 1) / (2 if j else 1) * (u > .004); dv = (r[i + 1, j] - r[max(i - 1, 0), j]) / (a[3] - a[2]) * (m - 1) / 2
                d = unit(d - np.array([np.clip(du, -1.6, 1.6), 0, np.clip(dv, -1.6, 1.6)]))
            if name == 'arm' and high > 0: high = high * (1 - .7 * step(v, .55, .84))  # they thin out to where the arm bends
            if name == 'gauntlet' and high > 0 and abs(u - .12) > .60: high = high * (.35 + .65 * step(v, .10, .32))
            p = p + d * high; return np.array([p[0] * s, p[1], p[2]]), np.array([d[0] * s, d[1], d[2]])
        result[name] = point
    return result


def slab(name, line, up, base, point, mesh, bevel, lined, flat):
    """One plate: a filled outline, bevelled, with sides that go down into what lies below."""
    from mathutils import Vector
    from mathutils.geometry import delaunay_2d_cdt
    su, sv = SCALE[name]; full = whole(line); p = np.array([(a * su, b * sv) for a, b in full]); q = []; centre = len(full) != len(line)
    for a, b in zip(p, np.roll(p, -1, 0)): k = max(1, int(round(np.linalg.norm(b - a) / mesh))); q += [a + (b - a) * i / k for i in range(k)]
    q = np.array(q)
    if centre:  # the two halves share a picture, so no face may cross the middle
        for i in range(len(q) - 1, -1, -1):
            a, b = q[i], q[(i + 1) % len(q)]
            if a[0] * b[0] < -1e-12: q = np.insert(q, i + 1, a + (b - a) * a[0] / (a[0] - b[0]), 0)
    n = len(q); turn = np.sign(np.sum(q[:, 0] * np.roll(q[:, 1], -1) - np.roll(q[:, 0], -1) * q[:, 1])); e = np.roll(q, -1, 0) - q; e /= np.linalg.norm(e, axis=1, keepdims=True)
    inn = np.stack([-e[:, 1], e[:, 0]], 1) * turn; mid = inn + np.roll(inn, 1, 0); mid /= np.maximum((mid * mid).sum(1, keepdims=True) / 2, .7); inner = q + mid * bevel
    lo, hi = q.min(0), q.max(0); g = np.stack(np.meshgrid(np.arange(lo[0], hi[0], mesh), np.arange(lo[1], hi[1], mesh)), 2).reshape(-1, 2); g = g[far(g[:, 0], g[:, 1], q) > mesh * .55 + bevel]; hem = [(i, (i + 1) % n) for i in range(n)]
    if centre: g = g[abs(g[:, 0]) > mesh * .4]; i = np.flatnonzero(abs(q[:, 0]) < 1e-9); inner[i, 0] = 0; hem.append((int(i[0]), int(i[-1])))
    V, _, T, *_ = delaunay_2d_cdt([Vector(a) for a in np.concatenate([inner, g])], hem, [], 1, 1e-7); V = np.array([a[:] for a in V])
    P, U, F = [], [], []; (l, d, w, h), (u0, u1), (v0, v1) = TILES[name]
    def add(pts, high):
        s = len(P)
        for a in pts: u, v = a[0] / su, a[1] / sv; P.append(point(u, v, high)[0]); u = abs(u) if v0 > 1 else u; U.append(((l + .5 + (u - u0) / (u1 - u0) * (w - 1)) / SIZE, (d + .5 + (v - v0) / (v1 - v0) * (h - 1)) / SIZE))
        return s
    a, b, c, t = add(q - mid * .0008, base), add(q, up - bevel * .8), add(inner, up), add(V, up)
    if flat:  # a facet: its face is pressed most of the way to a plane
        X = np.array(P); o = X[c:].mean(0); N = np.linalg.svd(X[c:] - o)[2][2]; off = np.outer((X[c:] - o) @ N, N) * flat; X[c:] -= off; X[b:c] -= off[:n]; P[:] = list(X)
    for x, y in ((a, b), (b, c)):
        for i in range(n): j = (i + 1) % n; F.append([x + i, x + j, y + j, y + i])
    F += [[t + i for i in f] for f in T]; tops = len(F); X = np.array(P)  # and all faces look outwards, on his right side too
    if sum(np.cross(X[t + k[1]] - X[t + k[0]], X[t + k[2]] - X[t + k[0]]) @ point(*(V[list(k)].mean(0) / [su, sv]))[1] for k in T) < 0: F[2 * n:] = [f[::-1] for f in F[2 * n:]]
    votes = [np.cross(X[f[2]] - X[f[0]], X[f[3]] - X[f[1]]) @ point(*(q[i] / [su, sv]))[1] for i, f in enumerate(F[n:2 * n])]
    if sum(votes) < 0: F[:2 * n] = [f[::-1] for f in F[:2 * n]]
    if lined: t = add(V, base); F += [[t + i for i in f][::-1] for f in ([k - (t - len(V)) for k in f] for f in F[2 * n:tops])]  # seen when his arm rises
    return P, F, U


HOLD = {'pad': (('upperArm', .75), ('chest', .25)), 'gauntlet': (('foreArm', 1),), 'hand': (('hand', 1),), 'core': (('chest', 1),)}


def pieces(tree, names, body, pulls):
    """All plates: points, faces, uvs and the pull of every joint in `names` on every point. `body`, `pulls`: the suit's points and their pulls, which the plates of trunk and upper arm follow."""
    P, F, U, W = [], [], [], []; pulls = pulls / np.maximum(pulls.sum(1, keepdims=True), 1e-9)
    for side, n in ((1, 'L'), (-1, 'R')):
        point = charts(tree, side)
        for name, plates in PLATES.items():
            if name == 'collar': continue  # it goes once round, see collar()
            for k, (line, finish, up, _) in enumerate(plates):
                if side < 0 and (name == 'core' or line[0][0] == 0 == line[-1][0]) and name in ('core', 'front', 'back'): continue
                over = k and name in ('pad', 'core') or 0 < k < 6 and name == 'gauntlet'; shell = name in ('pad', 'gauntlet') and k == 0; low = finish is PLATE and name != 'gauntlet'
                p, f, u = slab(name, line, up, plates[0][2] - .003 if over else up - .006 if shell else -.022 if name in ('core', 'gauntlet') else -.004, point[name], .017 if low or name == 'core' else .012, .0021 if low else .0016 if over or name in ('front', 'back') else .0026, shell, .35 if name == 'pad' and finish.mean() > .3 and k else .3 if name in ('front', 'back') and line[0][0] > .012 and finish.mean() < .3 else 0)
                if name in HOLD:
                    w = np.zeros(len(names)); w[[names.index(joint if joint == 'chest' else joint + n) for joint, _ in HOLD[name]]] = [pull for _, pull in HOLD[name]]; w = np.tile(w, (len(p), 1))
                    if name == 'hand' and k > 4: w *= .5; w[:, names.index('fingers' + n)] = .5
                else:
                    # a pad follows a wide patch of skin, so it caps the shoulder in every pose
                    d = np.linalg.norm(np.array(p)[:, None] - body[None], axis=2); m = 260 if name == 'pad' else 12; i = np.argpartition(d, m, 1)[:, :m]; g = 1 / (np.take_along_axis(d, i, 1) + (.06 if name == 'pad' else .01)); w = (pulls[i] * g[..., None]).sum(1) / g.sum(1, keepdims=True)
                F += [[i + len(P) for i in q] for q in f]; P += p; U += u; W.append(w)
    print('PIECES', sum(len(f) - 2 for f in F), 'triangles'); return [tuple(map(float, p)) for p in P], F, U, np.concatenate(W)


def seat(a):
    """How high the collar stands on him at the angle a (0 ahead, pi behind): its foot and its rim."""
    t = abs(a) / np.pi; return np.interp(t, [0, .2, .5, .65, .8, 1], [1.462, 1.480, 1.514, 1.516, 1.515, 1.515]), np.interp(t, [0, .1, .3, .5, .8, 1], [1.506, 1.513, 1.532, 1.546, 1.556, 1.558])


def neck(tree, axis):
    """A smooth, straight-walled sleeve about his neck: its middle (y) at a height, and how far it reaches at an angle and a height."""
    from mathutils import Vector
    y0, y1 = axis(1.47), axis(1.53); mid = lambda z: y0 + (y1 - y0) * (z - 1.47) / .06; turn = np.linspace(-np.pi, np.pi, 73); us = np.linspace(0, 1, 7); need = np.zeros((7, 73))
    for j, a in enumerate(turn):
        f, t = seat(a); side = step(abs(a), 1.1, 1.7)
        for i, u in enumerate(us):
            z = t + (f - t) * u; hit = tree.ray_cast(Vector((0, mid(z), z)), Vector((np.sin(a), -np.cos(a), 0)), .2); r = hit[3] if hit[0] else 9
            need[i, j] = min(r, need[0, j] + (1.2 - .9 * side - .28 * step(abs(a), 1.9, 2.6)) * (t - z)) if i else min(r, .11)  # ahead it runs out onto his collar bones, elsewhere it stands and the suit covers his shoulders
    need = np.maximum(need, need[:, ::-1])
    def even(r, least):
        for _ in range(6): r = np.maximum(r, least); r = np.convolve(np.r_[r[-3:-1], r, r[1:3]], np.array([1, 2, 3, 2, 1]) / 9, 'valid')
        return r + max(0, (least - r).max())  # nowhere within him
    top = even(need[0], need[0]); foot = np.max((need[2:] - top) / us[2:, None], 0) + top; foot = even(foot, foot); wall = top + (foot - top) * us[:, None]; top = top + even(np.maximum(need - wall, 0).max(0), 0 * top) * (1 - .75 * step(abs(turn), 1.9, 2.6))
    def reach(a, z): f, t = seat(a); return np.interp(a, turn, top) + (np.interp(a, turn, foot) - np.interp(a, turn, top)) * np.clip((t - z) / (t - f), 0, 1.3)
    return mid, reach


def bare(tree, axis):
    """Which points of the undersuit stay: all but its own neck, which the collar replaces."""
    mid, skin = neck(tree, axis)
    def keep(co):
        stay = np.ones(len(co), bool)
        for i in np.flatnonzero((abs(co[:, 0]) < .15) & (co[:, 2] > 1.462)): x, y, z = co[i]; y -= mid(z); a = np.arctan2(x, -y); stay[i] = z < seat(a)[0] + .004 or z < seat(a)[1] - .018 and np.hypot(x, y) > skin(a, z) + .017 - .013 * step(abs(a), .8, 1.4)
        return stay
    return keep


def collar(tree, axis, cols=44):
    """A stiff collar that stands round his neck: a rolled rim, open ahead in a small V, and a close band within it."""
    mid, skin = neck(tree, axis)
    P, F, U = [], [], []; (l, d, w, h), (u0, u1), (v0, v1) = TILES['collar']
    def add(a, z, out, u, v): c = skin(a, z) + out; P.append((c * np.sin(a), mid(z) - c * np.cos(a), z)); U.append(((l + .5 + (u - u0) / (u1 - u0) * (w - 1)) / SIZE, (d + .5 + (v - v0) / (v1 - v0) * (h - 1)) / SIZE))
    # its section, from the foot outside over the rim and down inside: share of the height, metres off the skin, v in the picture
    cut = [(-.28, .019, .02), (0, .0135, .10), (.35, .0125, .40), (.72, .0130, .76), (.80, .0127, .82), (.86, .0150, .88), (.95, .0152, .96), (1.0, .0133, 1.04), (.985, .0100, 1.10), (.88, .0082, 1.20), (.45, .0070, 1.45)]
    ends = lambda k: .13 + .27 * k  # radians from his middle at which it ends ahead: the V
    for s in np.linspace(-1, 1, cols + 1):
        for k, out, v in cut:
            e = ends(k); a = np.sign(s) * (np.pi - (np.pi - e) * abs(s)) if s else np.pi; f, t = seat(a); add(a, f + (t - f) * k, out - (.014 if k < 0 else .002) * step(abs(a), .9, 1.6), s, v)
    n = len(cut)
    for i in range(cols): F += [[i * n + j, i * n + j + 1, (i + 1) * n + j + 1, (i + 1) * n + j] for j in range(n - 1)]
    for c, turn in ((0, 1), (cols * n, -1)):  # the two ends ahead are closed
        s0 = len(P); P += P[c:c + n]; U += [((l + w * .5) / SIZE, (d + h * .60) / SIZE)] * n; F.append([s0 + j for j in range(n)][::turn])
    band = len(P); m = 21  # the band: seen only in the V and just above the rim's lining
    for a in np.linspace(-.8, .8, m):
        for z, out, v in ((1.452, .0085, 1.12), (1.478, .0065, 1.25), (1.505, .0062, 1.38), (1.5105, .0050, 1.42), (1.511, .0005, 1.46)): add(a, z, out, a * .6, v)
    F += [[band + i * 5 + j, band + i * 5 + j + 1, band + i * 5 + j + 6, band + i * 5 + j + 5] for i in range(m - 1) for j in range(4)]
    X = np.array(P); heart = np.array([0, mid(1.5), 0]); m = cols * (n - 1); out = lambda f, want: np.cross(X[f[2]] - X[f[0]], X[f[3]] - X[f[1]]) @ want; radial = lambda f: (X[f].mean(0) - heart) * [1, 1, 0]
    for fs in (range(m), range(m + 2, len(F))):  # each sheet turns as one, by the vote of its outer faces
        if sum(out(F[i], radial(F[i])) for i in fs if i >= m or i % (n - 1) < 5) < 0:
            for i in fs: F[i] = F[i][::-1]
    for i in (m, m + 1):
        if out(F[i], np.array([-np.sign(X[F[i][0]][0]), -.5, .3])) < 0: F[i] = F[i][::-1]
    return P, F, U
