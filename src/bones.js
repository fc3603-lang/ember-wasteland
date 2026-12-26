// 人形标准骨架：所有人物共用这 22 根骨头和同一个 T 形基准姿势，动作数据因此可以通用。L 为角色自己的左侧（+x），面朝 +z
export const BONES = ['hips', 'spine', 'spine1', 'chest', 'neck', 'head', 'clavL', 'armL', 'foreL', 'handL', 'clavR', 'armR', 'foreR', 'handR', 'thighL', 'calfL', 'footL', 'toeL', 'thighR', 'calfR', 'footR', 'toeR'];
export const PARENT = [-1, 0, 1, 2, 3, 4, 3, 6, 7, 8, 3, 10, 11, 12, 0, 14, 15, 16, 0, 18, 19, 20];
