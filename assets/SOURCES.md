# 素材来源（下载日期 2026-12-22）

| 用途 | 来源 | 授权 |
| --- | --- | --- |
| 墙面、地面材质 `t_*.webp`，道具 `props.bin`、`props.json`、`p_*.webp` | [Poly Haven](https://polyhaven.com/) | CC0，可商用，无需署名 |
| 步枪、重型枪、狙击枪的枪声，霰弹枪上膛声（`guns.bin`、`guns.json`） | [Snake's Authentic Gun Sounds](https://f8studios.itch.io/snakes-authentic-gun-sounds) | 页面写明可商用、无需署名；压缩包内没有授权文件 |
| 手枪、冲锋枪、霰弹枪的枪声，换弹声，空枪声（同上两个文件） | [Snake's SECOND Authentic Gun Sounds](https://f8studios.itch.io/snakes-second-authentic-gun-sounds-pack) | 页面正文写明 All sounds can be used commercially；作者 SnakeF8 在评论区答复 It's public domain。压缩包内没有授权文件（2026-12-22 核对页面） |
| 走跑动作曲线 `src/gait.js` | [Universal Animation Library 1](https://quaternius.itch.io/universal-animation-library)、[2](https://quaternius.itch.io/universal-animation-library-2)（Quaternius） | CC0，压缩包内附授权文件 |

全部经过缩小、合并或截取。转换脚本在 `tools/`，原始素材没有放进项目。

## 角色与道具模型（下载日期 2026-12-23）

`models.bin`、`models.json`、`m_*.webp`，均来自 Sketchfab，授权 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)，必须署名（游戏内“设置 → 素材署名”）。修改内容：减面、合并贴图、调色，部分重新摆放姿势并改绑骨骼。没有使用模型自带的动画。

| 文件名 | 用途 | 原模型 | 作者 |
| --- | --- | --- | --- |
| `walker` | 行尸 | [Zombie (Rigged & Animated)](https://sketchfab.com/3d-models/zombie-rigged-animated-131688807ad444609ed9b2ed572dc4aa) | Aiden Studios |
| `spitter` | 喷吐者 | [Zombie Hazmat](https://sketchfab.com/3d-models/zombie-hazmat-49b3b4307f6a4d2386fdb02354158d04) | LxNazarov |
| `brute` | 巨力兽 | [Three-Head Baby Mutant](https://sketchfab.com/3d-models/three-head-baby-mutant-a769a92a263d47488b8fb2136c2759fb) | LxNazarov |
| `gunner` | 暴徒枪手 | [Soldier fully rigged character](https://sketchfab.com/3d-models/soldier-fully-rigged-character-d5ee1b51099741d2b5e4010f4f781263) | Bad boy for life |
| `sentinel` | 盾卫机 | [Medium Mech Striker](https://sketchfab.com/3d-models/medium-mech-striker-27ba717c173a40b7841d2f2c6a89d823) | MSGDI |
| `drone` | 猎杀无人机 | [Industrial Drone - Rigged and Animated](https://sketchfab.com/3d-models/industrial-drone-rigged-and-animated-7ce7efc6c061403087a783ee84d34bef) | HighPolyDensity（文件内署名 Greeble3d） |
| `ally` | 友方无人机 | [Military Drone - Rigged and Animated](https://sketchfab.com/3d-models/military-drone-rigged-and-animated-c89889fc1fdf49a280cd546c1e3b7de9) | HighPolyDensity（文件内署名 Greeble3d） |
| `car` | 废弃轿车 | [Abandoned Generic Sedan 1 - Game Ready](https://sketchfab.com/3d-models/abandoned-generic-sedan-1-game-ready-6a2169dafc254f399387a679305bb1bf) | Rashad Ibrahimli |

已下载但没有使用：[Crawling mutated human](https://sketchfab.com/3d-models/crawling-mutated-human-a87532a3e89947159cc1303008c06eaf)（Elisey）。没有颜色贴图，效果不如内置的剥皮犬。

## 真人人物、武器与物品（下载日期 2026-12-24 至 25）

`actor_*`、`a_*`（人物，工具 `bake-actor.mjs`），`gear.*`、`g_*`（武器与物品，工具 `bake-gun.mjs`）。均来自 Sketchfab，授权 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)，必须署名。修改内容：改姿势、重新绑骨、减面、合并贴图、调色，只取部分部件。行尸、防护服、士兵三个模型见上表。

动作 `motion.bin`、`motion.json`：[Universal Animation Library 1](https://quaternius.itch.io/universal-animation-library)、[2](https://quaternius.itch.io/universal-animation-library-2)（Quaternius），CC0。

| 用途 | 原模型 | 作者 |
| --- | --- | --- |
| 特种兵 男 | [S.W.A.T. Operator](https://sketchfab.com/3d-models/swat-operator-9e82fabf26194896b5ad4a364d864eab) | Mateusz Woliński |
| 特种兵 女 | [female specops](https://sketchfab.com/3d-models/female-specops-367a37bf5c0b48e688195d915c5496a2) | DJMaesen |
| 刺客 男 | [Hooded Assassin](https://sketchfab.com/3d-models/hooded-assassin-ee784668436143bc865bf5d320f3d80c) | kanyewest |
| 刺客 女 | [Female Assassin](https://sketchfab.com/3d-models/female-assassin-7f34c090813942b4be66653b2492c029) | aaaadi |
| 法师 男、叛乱仿生人 | [SCI-FI SuperSoldier - Game-ready [ANIMATED]](https://sketchfab.com/3d-models/sci-fi-supersoldier-game-ready-animated-09e0bd9c9715463584cd847d9b30a140) | Sihgames |
| 法师 女 | [Sader 4k ver](https://sketchfab.com/3d-models/sader-4k-ver-5f7b7f18ed32471ca56ae5f3be1a5490) | sader |
| 生锈手枪、废铁 | [G19 Pistol, Game Ready, Free version](https://sketchfab.com/3d-models/g19-pistol-game-ready-free-version-e3412d9803f04bdaa97ad9b68ed665d7) | Rotuma |
| 左轮 | [357 Python Revolver (Rigged/Game Ready)](https://sketchfab.com/3d-models/357-python-revolver-riggedgame-ready-3b81c991e9c84236a5c03895f9ca0aa3) | Erai |
| 冲锋枪 | [MAC-11](https://sketchfab.com/3d-models/mac-11-9f0dbab63c6c4ab2bee9b141ed58383e) | SK3D |
| 泵动霰弹枪 | [Remington 870 POLICE MAGNUM](https://sketchfab.com/3d-models/remington-870-police-magnum-3dd0ec6a4d8a4347a528f7840694581b) | Jamie McFarlane |
| 双管短喷 | [Sawed-off Shotgun](https://sketchfab.com/3d-models/sawed-off-shotgun-955a7d1a195848b990bd8362396375bd) | Matthew-David |
| 突击步枪 | [Ar15](https://sketchfab.com/3d-models/ar15-924e1cc70ce34c8887c3031f7658889b) | wburton |
| 反器材步枪 | [Heavy Sniper Rifle](https://sketchfab.com/3d-models/heavy-sniper-rifle-ff516fd86b334cb2b73882f78ff3234d) | tnnv |
| 轻机枪 | [LMG](https://sketchfab.com/3d-models/lmg-8c24d7374ea64bdab1c30f49c69d5ed8) | DJMaesen |
| 钢筋弩 | [Battlefield Crossbow](https://sketchfab.com/3d-models/battlefield-crossbow-5db52fba190d469ba33fdc87298c197e) | Chellew |
| 火焰喷射器 | [Flamethrower](https://sketchfab.com/3d-models/flamethrower-e7c1cdba89454ec291e8a5bcaff446ee) | DJMaesen |
| 榴弹发射器 | [M79 Grenade Launcher](https://sketchfab.com/3d-models/m79-grenade-launcher-f1309916894a45e3ae6eb24f17f728d4) | denis1.eremin |
| 特斯拉线圈 | [Z-1V High-Voltage Pistol](https://sketchfab.com/3d-models/z-1v-high-voltage-pistol-725d65cfd7b045f89ccf178127e16c05) | valterjherson1 |
| 脉冲激光枪 | [AR-H470](https://sketchfab.com/3d-models/ar-h470-4b38c160243743d681d6fdaf3bd77ddb) | Frostoise |
| 武士刀 | [Katana](https://sketchfab.com/3d-models/katana-bee6931856084cd4886b2901226bca6a) | Joan LP |
| 弯刀 | [Machete](https://sketchfab.com/3d-models/machete-340a3bed238f48b0aa169c38e1e75066) | Belonosoff |
| 飞刀 | [Combat Knife](https://sketchfab.com/3d-models/combat-knife-48e00da7aeb94530a5d0e0c3d58ca274) | OverLord |
| 三种法杖 | [Sci Fi Staff](https://sketchfab.com/3d-models/sci-fi-staff-1fb307f8f1444f02bea30edefee3cc48) | zenkuri |
| 医疗包 | [Medkit_low](https://sketchfab.com/3d-models/medkit-low-d7ef295b68684fa39c1477b79879e890) | 3dmodelsst |
| 弹药 | [Ammo Box](https://sketchfab.com/3d-models/ammo-box-7769cee68de94d56ab1f15065091e917) | murilojones |
| 电子件 | [Circuit Board](https://sketchfab.com/3d-models/circuit-board-7d667eb9648d48bb9a91cd7d2ca456c8) | Philip Osborne |
| 化学品 | [Jerry Can - Game Ready PBR](https://sketchfab.com/3d-models/jerry-can-game-ready-pbr-612cdbbed93242c0b158c01fe2b5ea34) | Billy Jackman |
| 装备掉落 | [Tactical Explorer Backpack](https://sketchfab.com/3d-models/tactical-explorer-backpack-adc0e037e7ce458ebd5418ba8f30d22b) | yronthal |
| 屠夫 | [zombie Butcher](https://sketchfab.com/3d-models/zombie-butcher-c3066d1fded84c9997d5d95492710cf6) | antx |
| 胀气尸 | [The Bloated One](https://sketchfab.com/3d-models/the-bloated-one-012916b79a7f424cbf4bee5d7d380143) | SAVA |
| 剥皮犬 | [Skinless Hound - Exposed Muscle Beast](https://sketchfab.com/3d-models/skinless-hound-exposed-muscle-beast-571d10257011423fa4c4d450e36b350c) | Pigcraft |
| 母巢 | [Vampirical Blight Queen](https://sketchfab.com/3d-models/vampirical-blight-queen-943c5865b9f94ce48ccea253382c0d77) | HighPolyDensity |
| 巢虫 | [Vampirical Blight Drone](https://sketchfab.com/3d-models/vampirical-blight-drone-b214751af77b4609be858399923eea41) | HighPolyDensity |
| 自爆爬虫 | [Sci-Fi Spider Drone](https://sketchfab.com/3d-models/sci-fi-spider-drone-19e86f42c8604d27983841a89f6507fc) | zaina |
| OMEGA | [Spider Tank – Sci-Fi Combat Mech](https://sketchfab.com/3d-models/spider-tank-sci-fi-combat-mech-784b14ee5f694bb2ab08b0f6ef8872a0) | dg.flavio.israel |
| 能量核心、能量电池 | [Sci Fi Power Cell](https://sketchfab.com/3d-models/sci-fi-power-cell-814eedf8b7b345948d733f4f923cbecf) | roger.soucy |
| 数据 | [SSD Flash Drive](https://sketchfab.com/3d-models/ssd-flash-drive-5675e223c0664a12b39ed38d8f091109) | theohatkeindor |
| 布料 | [Folded Towel](https://sketchfab.com/3d-models/folded-towel-c5f9e72edf7d4b5eaa2ec9b95c3b099d) | Nicothin |
