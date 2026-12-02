import { discoverPackageSkills } from '../../../skills/scripts/package-skills.mjs'

/**
 * `/ai` 页面在站点构建期按 discovery 自动生成随包技能清单，不需要生成文件或手动同步。
 * 发现逻辑位于仓库根工具脚本，随 workspace 根依赖安装；只统计已跟踪的 skill 目录，
 * 本地新增技能需先 `git add` 并重启 dev 才会出现。
 */
export default {
  async load() {
    const packages = await discoverPackageSkills()
    return { packageSkills: packages.flatMap(pkg => pkg.skills).sort() }
  },
}
