// 天眼查备案信息抓取器 - 内容脚本
(function() {
    'use strict';

    // 标记content script已加载
    window.__beianScraperLoaded = true;

    // 监听来自popup的消息
    chrome.runtime.onMessage.addListener(function(request, sender, sendResponse) {
        try {
            if (request.action === 'scrape') {
                const data = scrapeCurrentPage();
                const nextUrl = getNextPageUrl();
                sendResponse({ success: true, data: data, nextUrl: nextUrl });
            } else if (request.action === 'checkLoaded') {
                sendResponse({ success: true, loaded: true });
            } else {
                sendResponse({ success: false, error: 'unknown action' });
            }
        } catch (e) {
            sendResponse({ success: false, error: e.message });
        }
        return true;
    });

    // 获取下一页URL和总页数信息
    function getNextPageUrl() {
        // 方法1：找当前页码标记，然后找下一个链接
        var paginationLinks = document.querySelectorAll('.pagination a');
        var currentIdx = -1;
        for (var i = 0; i < paginationLinks.length; i++) {
            var cls = paginationLinks[i].getAttribute('class') || '';
            if (cls.indexOf('-current') !== -1) {
                currentIdx = i;
                break;
            }
        }
        if (currentIdx >= 0) {
            // 当前页的下一个li中的a就是下一页
            var currentLi = paginationLinks[currentIdx].parentElement;
            if (currentLi) {
                var nextLi = currentLi.nextElementSibling;
                if (nextLi) {
                    var nextA = nextLi.querySelector('a');
                    if (nextA) {
                        var href = nextA.getAttribute('href');
                        if (href) {
                            return normalizeUrl(href);
                        }
                    }
                }
            }
        }

        // 方法2：找所有带-next class的链接
        for (var j = 0; j < paginationLinks.length; j++) {
            var cls2 = paginationLinks[j].getAttribute('class') || '';
            if (cls2.indexOf('-next') !== -1) {
                var href2 = paginationLinks[j].getAttribute('href');
                if (href2) {
                    return normalizeUrl(href2);
                }
            }
        }

        // 方法3：根据当前URL构造
        var currentUrl = window.location.href;
        var pageMatch = currentUrl.match(/\/p(\d+)$/);
        if (pageMatch) {
            var nextPageNum = parseInt(pageMatch[1]) + 1;
            return currentUrl.replace(/\/p\d+$/, '/p' + nextPageNum);
        } else if (currentUrl.indexOf('/search/') !== -1) {
            return currentUrl.replace(/\/$/, '') + '/p2';
        }

        return null;
    }

    function normalizeUrl(href) {
        if (href.startsWith('http')) return href;
        return window.location.origin + href;
    }

    // 抓取当前页面数据
    function scrapeCurrentPage() {
        var data = [];
        // 方式1：通过表格class
        var table = document.querySelector('table.table.-ranking') || document.querySelector('table.-ranking');
        if (!table) {
            // 方式2：尝试所有table
            var tables = document.querySelectorAll('table');
            for (var t = 0; t < tables.length; t++) {
                var ths = tables[t].querySelectorAll('thead th');
                if (ths.length >= 5) {
                    table = tables[t];
                    break;
                }
            }
        }
        if (!table) return data;

        var rows = table.querySelectorAll('tbody tr');
        for (var i = 0; i < rows.length; i++) {
            var cells = rows[i].querySelectorAll('td');
            if (cells.length >= 5) {
                var item = {
                    index: cells[0].textContent.trim(),
                    filingNumber: cells[1].textContent.trim(),
                    organization: cells[2].textContent.trim(),
                    websiteName: cells.length >= 6 ? cells[3].textContent.trim() : '-',
                    domain: cells.length >= 6 ? cells[4].textContent.trim() : cells[3].textContent.trim(),
                    reviewDate: cells.length >= 6 ? cells[5].textContent.trim() : cells[cells.length - 1].textContent.trim()
                };
                data.push(item);
            }
        }
        return data;
    }

    // 注入浮动按钮
    function injectFloatingButton() {
        if (document.getElementById('beian-scraper-btn')) return;
        var btn = document.createElement('div');
        btn.id = 'beian-scraper-btn';
        btn.innerHTML = '📊 抓取本页';
        btn.onclick = function() {
            var data = scrapeCurrentPage();
            if (data.length > 0) {
                exportToCSV(data);
                btn.innerHTML = '✅ 已抓取 ' + data.length + ' 条';
                setTimeout(function() { btn.innerHTML = '📊 抓取本页'; }, 2000);
            } else {
                btn.innerHTML = '⚠️ 未找到数据';
                setTimeout(function() { btn.innerHTML = '📊 抓取本页'; }, 2000);
            }
        };
        document.body.appendChild(btn);
    }

    // 导出为CSV
    function exportToCSV(data) {
        var headers = ['序号', '备案号', '主办单位', '网站名称', '域名', '审核时间'];
        var rows = [headers.join(',')];
        for (var i = 0; i < data.length; i++) {
            var item = data[i];
            rows.push([
                '"' + item.index + '"',
                '"' + item.filingNumber + '"',
                '"' + item.organization.replace(/"/g, '""') + '"',
                '"' + item.websiteName.replace(/"/g, '""') + '"',
                '"' + item.domain + '"',
                '"' + item.reviewDate + '"'
            ].join(','));
        }
        var csvContent = rows.join('\n');
        var blob = new Blob(['\ufeff' + csvContent], { type: 'text/csv;charset=utf-8;' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = '备案信息_' + new Date().toISOString().slice(0, 10) + '.csv';
        a.click();
        URL.revokeObjectURL(url);
    }

    // 等待DOM加载完成后注入
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', injectFloatingButton);
    } else {
        injectFloatingButton();
    }
})();