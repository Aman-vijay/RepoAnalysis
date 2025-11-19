export function rankProjects(projects) {
  return projects.map(p => {
    let score = 0;
    
    // Base score from complexity (0-50 points)
    score += (p.analysis?.complexityScore || 0) * 5;
    
    // Star power (2 points per star)
    score += (p.stars || 0) * 2;
    
    // Recent activity (Last 6 months = +5 points)
    const sixMonthsAgo = new Date();
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);
    if (new Date(p.updated_at) > sixMonthsAgo) {
      score += 5;
    }
    
    // Has live link? (+10 points)
    // Check if homepage is set or description contains http
    if (p.url || (p.description && p.description.includes("http"))) {
      score += 10;
    }

    return { ...p, score };
  }).sort((a, b) => b.score - a.score);
}

export function filterProjects(projects, criteria) {
  if (!criteria) return projects;
  
  return projects.filter(p => {
    if (criteria.domain && p.analysis?.domain !== criteria.domain) return false;
    if (criteria.tech && !p.analysis?.techUsed.toLowerCase().includes(criteria.tech.toLowerCase())) return false;
    return true;
  });
}

export function getUniqueDomains(projects) {
  const domains = new Set(projects.map(p => p.analysis?.domain).filter(Boolean));
  return Array.from(domains);
}

export function getUniqueTech(projects) {
  const techSet = new Set();
  projects.forEach(p => {
    if (p.analysis?.techUsed) {
      p.analysis.techUsed.split(',').forEach(t => techSet.add(t.trim()));
    }
  });
  return Array.from(techSet).sort();
}
