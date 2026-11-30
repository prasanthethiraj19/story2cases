import type { GenerationResult, TestCase } from '../types.js';
import { escapeSingle, pascalCase, storyLabel, storyTitleWithoutId } from './util.js';

export function seleniumClassName(result: GenerationResult): string {
  const bare = storyTitleWithoutId(result.story.id, result.story.title);
  return `${pascalCase(result.story.id)}${pascalCase(bare)}Test`;
}

export function toSeleniumJava(result: GenerationResult): string {
  const { story, testCases, stats } = result;
  const className = seleniumClassName(result);
  const label = storyLabel(story.id, story.title);
  const out: string[] = [];

  out.push('package tests;');
  out.push('');
  out.push('import org.openqa.selenium.By;');
  out.push('import org.openqa.selenium.WebDriver;');
  out.push('import org.openqa.selenium.WebElement;');
  out.push('import org.openqa.selenium.chrome.ChromeDriver;');
  out.push('import org.openqa.selenium.support.ui.ExpectedConditions;');
  out.push('import org.openqa.selenium.support.ui.WebDriverWait;');
  out.push('import org.testng.Assert;');
  out.push('import org.testng.annotations.AfterMethod;');
  out.push('import org.testng.annotations.BeforeMethod;');
  out.push('import org.testng.annotations.Test;');
  out.push('');
  out.push('import java.time.Duration;');
  out.push('');
  out.push(`/** Generated from ${label}.`);
  out.push(` *  ${stats.total} cases across ${story.acceptanceCriteria.length} acceptance criteria.`);
  out.push(' *  Scaffold: replace each TODO locator and value before running. */');
  out.push(`public class ${className} {`);
  out.push('');
  out.push(`  private static final String BASE_URL = "http://localhost:3000"; // TODO`);
  out.push('  private WebDriver driver;');
  out.push('  private WebDriverWait wait;');
  out.push('');
  out.push('  @BeforeMethod');
  out.push('  public void setUp() {');
  out.push('    driver = new ChromeDriver();');
  out.push('    driver.manage().window().maximize();');
  out.push('    wait = new WebDriverWait(driver, Duration.ofSeconds(10));');
  out.push('    driver.get(BASE_URL); // TODO: reach the starting state / login');
  out.push('  }');
  out.push('');
  out.push('  @AfterMethod');
  out.push('  public void tearDown() {');
  out.push('    if (driver != null) driver.quit();');
  out.push('  }');
  out.push('');

  testCases.forEach((tc, i) => {
    out.push(...caseMethod(tc, i + 1));
    out.push('');
  });

  out.push('}');
  out.push('');
  return out.join('\n');
}

function caseMethod(tc: TestCase, order: number): string[] {
  const out: string[] = [];
  const tags = [`@${tc.priority}`, `@${tc.type}`, ...(tc.acId ? [`@${tc.acId}`] : [])];
  out.push(`  @Test(priority = ${order}, description = "${escapeSingle(`${tc.id} ${tc.title}`)}")`);
  out.push(`  public void ${methodName(tc, order)}() {`);
  out.push(`    // tags: ${tags.join(' ')}`);

  if (tc.preconditions.length) {
    out.push('    // Preconditions');
    for (const p of tc.preconditions) out.push(`    // - ${p}`);
  }

  tc.steps.forEach((step, i) => {
    out.push(`    // Step ${i + 1}: ${step.action}`);
    for (const line of actionLines(step.action, step.expected)) out.push(`    ${line}`);
  });

  out.push('    // Expected result');
  out.push(`    Assert.assertTrue(driver.getPageSource().contains("${escapeSingle(tc.expectedResult)}"),`);
  out.push(`        "Expected: ${escapeSingle(tc.expectedResult)}"); // TODO`);
  out.push('  }');
  return out;
}

function methodName(tc: TestCase, order: number): string {
  const bare = tc.title.replace(/^verify\s+/i, '');
  return `tc${String(order).padStart(3, '0')}${pascalCase(bare)}`;
}

function actionLines(action: string, expected?: string): string[] {
  const a = action.toLowerCase();
  const note = `// TODO: ${action}`;

  if (/reload|re-open|reopen|refresh/.test(a)) {
    return ['driver.navigate().refresh();', ...assertContains(expected)];
  }
  if (/log ?in|sign in|authenticate|navigate|open the|go to|launch|load the|entry point/.test(a)) {
    return [`driver.get(BASE_URL); ${note}`, ...assertContains(expected)];
  }
  if (/select|choose/.test(a)) {
    return [`new org.openqa.selenium.support.ui.Select(driver.findElement(By.id("todo"))).selectByVisibleText("<option>"); ${note}`, ...assertContains(expected)];
  }
  if (/upload|attach/.test(a)) {
    return [`driver.findElement(By.id("todo")).sendKeys("<absolute-path>"); ${note}`, ...assertContains(expected)];
  }
  if (/enter|type|fill|input|provide|leave .* empty/.test(a)) {
    return [`WebElement field = wait.until(ExpectedConditions.visibilityOfElementLocated(By.id("todo")));`, `field.clear();`, `field.sendKeys("<value>"); ${note}`, ...assertContains(expected)];
  }
  if (/click|press|tap|submit|pay/.test(a)) {
    return [`wait.until(ExpectedConditions.elementToBeClickable(By.id("todo"))).click(); ${note}`, ...assertContains(expected)];
  }
  if (/api|endpoint|request|call the/.test(a)) {
    return [`// API step: ${action} (assert via response body or DB check)`, ...assertContains(expected)];
  }
  return [note, ...assertContains(expected)];
}

function assertContains(expected?: string): string[] {
  if (!expected) return [];
  return [`Assert.assertTrue(driver.getPageSource().contains("${escapeSingle(expected)}"), "${escapeSingle(expected)}"); // TODO`];
}
